import puppeteer, { type Browser, type BrowserWorker, type Page, type WorkersLaunchOptions } from "@cloudflare/puppeteer";
import {
  loadProfile,
  profileIdentity,
  profileImageCacheControl,
  type LoadedProfile,
  type LoadProfileOptions,
  type ProfileIdentity,
} from "../server/profile-data.ts";
import {
  collectProfileArtworkChains,
  computeProfileContentHash,
  isAllowedRasterImageContentType,
  normalizeRelativeAssetPath,
  PROFILE_IMAGE_MAX_ARTWORK_BYTES,
  PROFILE_IMAGE_RENDER_VERSION,
  publicAssetUrl,
  validateRemoteArtworkUrl,
  validateRenderedPng,
  type BrowserRenderSummary,
} from "../shared/profile-image-render.ts";
import {
  BRAWL_FONT_BASE64,
  CLASH_FONT_BASE64,
  PROFILE_CARD_RENDERER_SCRIPT,
  RENDERER_BUNDLE_HASH,
} from "./generated/profile-card-renderer.ts";

export type ProfileImageEnv = {
  CARDS: R2Bucket;
  BROWSER: Fetcher;
  /** Optional Workers Static Assets binding to serve first-party artwork without an external fetch. */
  ASSETS?: Fetcher;
  /** Optional Convex overrides if not already exposed via process.env. */
  CONVEX_URL?: string;
  CONVEX_SITE_URL?: string;
};

const CANONICAL_ORIGIN = "https://statsconnect.app";
const BROWSER_MAX_AGE_SECONDS = 300;
const FRESH_TTL_SECONDS = 3600;
const STALE_TTL_SECONDS = 86400;
const STALE_EDGE_SHIELD_SECONDS = 30;
const FRESH_TTL_MS = FRESH_TTL_SECONDS * 1000;
const STALE_TTL_MS = STALE_TTL_SECONDS * 1000;
const REVALIDATE_COOLDOWN_MS = 30_000;
const REVALIDATE_MAP_LIMIT = 512;

const REMOTE_ARTWORK_CACHE_SECONDS = 86400;
const FIRST_PARTY_ARTWORK_CACHE_SECONDS = 604800;
const ARTWORK_FETCH_TIMEOUT_MS = 5000;
const BROWSER_RENDER_TIMEOUT_MS = 15_000;
const BROWSER_CLOSE_TIMEOUT_MS = 2000;
const MAX_CONCURRENT_RENDERS = 3;
const CDP_CHUNK_CHARS = 240_000;
const MAX_REQUEST_URL_LENGTH = 512;
const EDGE_CACHE_NAME = `profile-cards-v${PROFILE_IMAGE_RENDER_VERSION}`;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

type CardR2Metadata = {
  renderVersion: string;
  contentHash: string;
  generatedAt: number;
  freshUntil: number;
  staleUntil: number;
};

type RenderViaBrowserResult = {
  bytes: Uint8Array;
  fontLoaded: boolean;
};

type FetchedArtworkSet = {
  assets: Map<string, string>;
  degraded: boolean;
};

export type ProfileImageDependencies = {
  loadProfile: (identity: ProfileIdentity, options?: LoadProfileOptions) => Promise<LoadedProfile>;
  launchBrowser: (endpoint: BrowserWorker, options?: WorkersLaunchOptions) => Promise<Browser>;
  fetchFn: typeof fetch;
  getEdgeCache: () => Promise<Cache | undefined>;
  now: () => number;
  maxConcurrentRenders: number;
};

const defaultDependencies: ProfileImageDependencies = {
  loadProfile,
  launchBrowser: (endpoint, options) => puppeteer.launch(endpoint, options),
  fetchFn: (input, init) => fetch(input, init),
  getEdgeCache: async () =>
    typeof caches === "undefined" ? undefined : await caches.open(EDGE_CACHE_NAME),
  now: () => Date.now(),
  maxConcurrentRenders: MAX_CONCURRENT_RENDERS,
};

/** Pure in-memory isolate guards (primitive values only; never stores I/O objects across requests). */
type IsolateState = {
  activeBrowserRenders: number;
  recentRevalidations: Map<string, number>;
};

const defaultIsolateState: IsolateState = {
  activeBrowserRenders: 0,
  recentRevalidations: new Map(),
};

export function canonicalProfileImageUrl(identity: ProfileIdentity): string {
  return `${CANONICAL_ORIGIN}/api/profile-image?game=${identity.game}&tag=${identity.tag}`;
}

export function profileCardR2Key(identity: ProfileIdentity): string {
  return `cards/v${PROFILE_IMAGE_RENDER_VERSION}/${identity.game}/${identity.tag}.png`;
}

function formatEtag(contentHash: string): string {
  return `"${contentHash.slice(0, 32)}"`;
}

function matchesIfNoneMatch(request: Request, etag: string): boolean {
  const header = request.headers.get("if-none-match");
  if (!header) return false;
  for (const raw of header.split(",")) {
    const candidate = raw.trim();
    if (candidate === "*") return true;
    const normalized = candidate.startsWith("W/") ? candidate.slice(2).trim() : candidate;
    if (normalized === etag) return true;
  }
  return false;
}

function freshCacheControl(remainingFreshSeconds: number): string {
  const sMaxAge = Math.max(1, Math.floor(remainingFreshSeconds));
  const maxAge = Math.min(BROWSER_MAX_AGE_SECONDS, sMaxAge);
  return `public, max-age=${maxAge}, s-maxage=${sMaxAge}, stale-while-revalidate=${STALE_TTL_SECONDS}`;
}

function hasPngMagic(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 24) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function parseCardMetadata(raw: Record<string, string> | undefined): CardR2Metadata | undefined {
  if (!raw) return undefined;
  if (raw.renderVersion !== PROFILE_IMAGE_RENDER_VERSION) return undefined;
  const contentHash = raw.contentHash ?? "";
  if (!/^[0-9a-f]{64}$/.test(contentHash)) return undefined;
  const generatedAt = Number(raw.generatedAt);
  const freshUntil = Number(raw.freshUntil);
  const staleUntil = Number(raw.staleUntil);
  if (
    !Number.isFinite(generatedAt) ||
    !Number.isFinite(freshUntil) ||
    !Number.isFinite(staleUntil) ||
    freshUntil < generatedAt ||
    staleUntil < freshUntil
  ) {
    return undefined;
  }
  return { renderVersion: raw.renderVersion, contentHash, generatedAt, freshUntil, staleUntil };
}

function buildCardMetadata(contentHash: string, now: number): Record<string, string> {
  const freshUntil = now + FRESH_TTL_MS;
  const staleUntil = freshUntil + STALE_TTL_MS;
  return {
    renderVersion: PROFILE_IMAGE_RENDER_VERSION,
    contentHash,
    generatedAt: String(now),
    freshUntil: String(freshUntil),
    staleUntil: String(staleUntil),
  };
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
  }
  let binary = "";
  const chunkSize = 8192;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize);
    let chunk = "";
    for (let i = 0; i < slice.length; i += 1) {
      chunk += String.fromCharCode(slice[i]!);
    }
    binary += chunk;
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    const buf = Buffer.from(base64, "base64");
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function createPngResponse(
  bytes: Uint8Array | null,
  options: {
    cacheControl: string;
    cacheStatus: string;
    etag?: string;
    contentLength?: number;
    status?: number;
  },
): Response {
  const headers = new Headers({
    "Content-Type": "image/png",
    "Cache-Control": options.cacheControl,
    "X-Card-Cache": options.cacheStatus,
  });
  if (options.etag) headers.set("ETag", options.etag);
  const length = options.contentLength ?? bytes?.byteLength;
  if (length !== undefined) headers.set("Content-Length", String(length));
  return new Response(bytes ? new Uint8Array(bytes) : null, {
    status: options.status ?? 200,
    headers,
  });
}

function notModifiedResponse(etag: string, cacheControl: string, cacheStatus: string): Response {
  return new Response(null, {
    status: 304,
    headers: {
      ETag: etag,
      "Cache-Control": cacheControl,
      "X-Card-Cache": cacheStatus,
    },
  });
}

function unavailableResponse(retryAfterSeconds?: number): Response {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (retryAfterSeconds !== undefined) headers["Retry-After"] = String(retryAfterSeconds);
  return new Response("Player image is temporarily unavailable", { status: 503, headers });
}

async function putEdgeCache(
  edgeCache: Cache | undefined,
  cacheKey: Request,
  bytes: Uint8Array,
  etag: string,
  cacheControl: string,
): Promise<void> {
  if (!edgeCache) return;
  try {
    const response = createPngResponse(bytes, {
      cacheControl,
      cacheStatus: "edge-hit",
      etag,
    });
    await edgeCache.put(cacheKey, response);
  } catch {
    // Edge cache writes are best-effort; R2 remains the cross-PoP source of truth.
  }
}

async function putR2Card(
  bucket: R2Bucket,
  r2Key: string,
  bytes: Uint8Array,
  contentHash: string,
  now: number,
): Promise<void> {
  try {
    await bucket.put(r2Key, bytes, {
      httpMetadata: {
        contentType: "image/png",
        cacheControl: profileImageCacheControl,
      },
      customMetadata: buildCardMetadata(contentHash, now),
    });
  } catch {
    // R2 write failures should not break serving an already-rendered valid PNG.
  }
}

function syncBackendEnv(env: ProfileImageEnv): void {
  if (typeof process === "undefined" || !process.env) return;
  if (env.CONVEX_URL && !process.env.CONVEX_URL && !process.env.VITE_CONVEX_URL) {
    process.env.CONVEX_URL = env.CONVEX_URL;
  }
  if (env.CONVEX_SITE_URL && !process.env.CONVEX_SITE_URL && !process.env.VITE_CONVEX_SITE_URL) {
    process.env.CONVEX_SITE_URL = env.CONVEX_SITE_URL;
  }
}

function shouldStartRevalidation(state: IsolateState, key: string, now: number): boolean {
  const previous = state.recentRevalidations.get(key);
  if (previous !== undefined && now - previous < REVALIDATE_COOLDOWN_MS) {
    return false;
  }
  if (state.recentRevalidations.size >= REVALIDATE_MAP_LIMIT) {
    for (const [entryKey, timestamp] of state.recentRevalidations.entries()) {
      if (now - timestamp >= REVALIDATE_COOLDOWN_MS) {
        state.recentRevalidations.delete(entryKey);
      }
    }
    if (state.recentRevalidations.size >= REVALIDATE_MAP_LIMIT) {
      const oldest = state.recentRevalidations.keys().next().value;
      if (oldest !== undefined) state.recentRevalidations.delete(oldest);
    }
  }
  state.recentRevalidations.set(key, now);
  return true;
}

async function readValidatedImageResponse(response: Response): Promise<{ mime: string; bytes: Uint8Array } | undefined> {
  if (!response.ok) return undefined;
  const contentType = response.headers.get("content-type");
  if (!isAllowedRasterImageContentType(contentType)) return undefined;
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > PROFILE_IMAGE_MAX_ARTWORK_BYTES) {
    return undefined;
  }
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength === 0 || buffer.byteLength > PROFILE_IMAGE_MAX_ARTWORK_BYTES) {
    return undefined;
  }
  const mime = contentType!.split(";", 1)[0]!.trim().toLowerCase();
  return { mime, bytes: new Uint8Array(buffer) };
}

async function fetchSingleArtworkDataUrl(
  game: ProfileIdentity["game"],
  source: string,
  env: ProfileImageEnv,
  ctx: ExecutionContext,
  deps: ProfileImageDependencies,
): Promise<string | undefined> {
  const isRelative = source.startsWith("/");
  let resolvedUrl: string;
  if (isRelative) {
    const publicUrl = publicAssetUrl(game, source, CANONICAL_ORIGIN);
    if (!publicUrl) return undefined;
    resolvedUrl = publicUrl;
    // Prefer the direct Workers Static Assets binding when available to avoid an external hop.
    if (env.ASSETS) {
      try {
        const assetResponse = await env.ASSETS.fetch(new Request(resolvedUrl, { method: "GET" }));
        const validated = await readValidatedImageResponse(assetResponse);
        if (validated) {
          return `data:${validated.mime};base64,${uint8ArrayToBase64(validated.bytes)}`;
        }
      } catch {
        // Fall through to cached public asset fetch.
      }
    }
  } else {
    const validatedUrl = validateRemoteArtworkUrl(source);
    if (!validatedUrl) return undefined;
    resolvedUrl = validatedUrl.toString();
  }

  const edgeCache = await deps.getEdgeCache();
  const artworkCacheKey = new Request(resolvedUrl, { method: "GET" });
  if (edgeCache) {
    try {
      const cached = await edgeCache.match(artworkCacheKey);
      if (cached) {
        const validated = await readValidatedImageResponse(cached);
        if (validated) {
          return `data:${validated.mime};base64,${uint8ArrayToBase64(validated.bytes)}`;
        }
      }
    } catch {
      // Ignore edge cache read failures.
    }
  }

  try {
    const response = await deps.fetchFn(resolvedUrl, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(ARTWORK_FETCH_TIMEOUT_MS),
    });
    const validated = await readValidatedImageResponse(response);
    if (!validated) return undefined;
    if (edgeCache) {
      const ttl = isRelative ? FIRST_PARTY_ARTWORK_CACHE_SECONDS : REMOTE_ARTWORK_CACHE_SECONDS;
      const cacheCopy = new Response(new Uint8Array(validated.bytes), {
        status: 200,
        headers: {
          "Content-Type": validated.mime,
          "Cache-Control": `public, max-age=${ttl}, s-maxage=${ttl}`,
        },
      });
      ctx.waitUntil(edgeCache.put(artworkCacheKey, cacheCopy).catch(() => {}));
    }
    return `data:${validated.mime};base64,${uint8ArrayToBase64(validated.bytes)}`;
  } catch {
    return undefined;
  }
}

async function prefetchProfileArtwork(
  profile: LoadedProfile,
  env: ProfileImageEnv,
  ctx: ExecutionContext,
  deps: ProfileImageDependencies,
): Promise<FetchedArtworkSet> {
  const chains = collectProfileArtworkChains(profile);
  const perRequestCache = new Map<string, Promise<string | undefined>>();
  const loadCandidate = (source: string): Promise<string | undefined> => {
    const key = normalizeRelativeAssetPath(source) ?? source;
    let pending = perRequestCache.get(key);
    if (!pending) {
      pending = fetchSingleArtworkDataUrl(profile.game, source, env, ctx, deps);
      perRequestCache.set(key, pending);
    }
    return pending;
  };

  const assets = new Map<string, string>();
  let degraded = false;

  await Promise.all(
    chains.map(async (chain) => {
      for (const source of chain.sources) {
        const dataUrl = await loadCandidate(source);
        if (dataUrl) {
          assets.set(normalizeRelativeAssetPath(source) ?? source, dataUrl);
          if (chain.degradedFallbackSources?.has(source)) {
            degraded = true;
          }
          return;
        }
      }
      if (chain.required) {
        degraded = true;
      }
    }),
  );

  return { assets, degraded };
}

type InjectedCardRenderer = {
  reset: () => void;
  setAssetsBatch: (entries: Array<[string, string]>) => void;
  appendAsset: (key: string, chunk: string) => void;
  appendFont: (family: string, chunk: string) => void;
  render: (profile: LoadedProfile) => Promise<BrowserRenderSummary>;
  readChunk: (offset: number, length: number) => string;
};

async function uploadAssetsAndFontToPage(
  page: Page,
  game: ProfileIdentity["game"],
  assets: Map<string, string>,
): Promise<void> {
  const fontFamily = game === "cr" ? "Share Royale" : "Brawl Card Display";
  const fontBase64 = game === "cr" ? CLASH_FONT_BASE64 : BRAWL_FONT_BASE64;

  for (let offset = 0; offset < fontBase64.length; offset += CDP_CHUNK_CHARS) {
    const chunk = fontBase64.slice(offset, offset + CDP_CHUNK_CHARS);
    await page.evaluate(
      (family: string, slice: string) => {
        (globalThis as unknown as { __statsConnectCardRenderer?: InjectedCardRenderer })
          .__statsConnectCardRenderer?.appendFont(family, slice);
      },
      fontFamily,
      chunk,
    );
  }

  let smallBatch: Array<[string, string]> = [];
  let smallBatchChars = 0;
  const flushSmallBatch = async () => {
    if (smallBatch.length === 0) return;
    const batch = smallBatch;
    smallBatch = [];
    smallBatchChars = 0;
    await page.evaluate((entries: Array<[string, string]>) => {
      (globalThis as unknown as { __statsConnectCardRenderer?: InjectedCardRenderer })
        .__statsConnectCardRenderer?.setAssetsBatch(entries);
    }, batch);
  };

  for (const [key, dataUrl] of assets.entries()) {
    if (dataUrl.length <= CDP_CHUNK_CHARS) {
      if (smallBatchChars + dataUrl.length > CDP_CHUNK_CHARS) {
        await flushSmallBatch();
      }
      smallBatch.push([key, dataUrl]);
      smallBatchChars += dataUrl.length;
    } else {
      await flushSmallBatch();
      for (let offset = 0; offset < dataUrl.length; offset += CDP_CHUNK_CHARS) {
        const chunk = dataUrl.slice(offset, offset + CDP_CHUNK_CHARS);
        await page.evaluate(
          (assetKey: string, slice: string) => {
            (globalThis as unknown as { __statsConnectCardRenderer?: InjectedCardRenderer })
              .__statsConnectCardRenderer?.appendAsset(assetKey, slice);
          },
          key,
          chunk,
        );
      }
    }
  }
  await flushSmallBatch();
}

async function renderCardInPage(
  page: Page,
  profile: LoadedProfile,
  assets: Map<string, string>,
): Promise<RenderViaBrowserResult> {
  await page.setRequestInterception(true);
  page.on("request", (intercepted) => {
    const url = intercepted.url();
    if (url === "about:blank" || url.startsWith("data:")) {
      void intercepted.continue().catch(() => {});
    } else {
      void intercepted.abort("blockedbyclient").catch(() => {});
    }
  });

  await page.addScriptTag({ content: PROFILE_CARD_RENDERER_SCRIPT });
  await page.evaluate(() => {
    (globalThis as unknown as { __statsConnectCardRenderer?: InjectedCardRenderer })
      .__statsConnectCardRenderer?.reset();
  });

  await uploadAssetsAndFontToPage(page, profile.game, assets);

  const summary = (await page.evaluate((payload: LoadedProfile) => {
    const controller = (globalThis as unknown as { __statsConnectCardRenderer?: InjectedCardRenderer })
      .__statsConnectCardRenderer;
    if (!controller) throw new Error("Card renderer bundle was not initialized");
    return controller.render(payload);
  }, profile)) as BrowserRenderSummary;

  let base64: string;
  if (summary.inlineBase64 !== undefined) {
    base64 = summary.inlineBase64;
  } else {
    const chunks: string[] = [];
    for (let offset = 0; offset < summary.totalLength; offset += CDP_CHUNK_CHARS) {
      const chunk = (await page.evaluate(
        (start: number, length: number) => {
          const controller = (globalThis as unknown as { __statsConnectCardRenderer?: InjectedCardRenderer })
            .__statsConnectCardRenderer;
          if (!controller) throw new Error("Card renderer bundle was not initialized");
          return controller.readChunk(start, length);
        },
        offset,
        CDP_CHUNK_CHARS,
      )) as string;
      chunks.push(chunk);
    }
    base64 = chunks.join("");
  }

  const bytes = base64ToUint8Array(base64);
  const validation = validateRenderedPng(bytes);
  if (!validation.ok) {
    throw new Error(`Rendered PNG failed validation: ${validation.reason}`);
  }
  return { bytes, fontLoaded: summary.fontLoaded };
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function renderProfileWithBrowserRun(
  profile: LoadedProfile,
  assets: Map<string, string>,
  env: ProfileImageEnv,
  deps: ProfileImageDependencies,
  state: IsolateState,
): Promise<RenderViaBrowserResult> {
  if (state.activeBrowserRenders >= deps.maxConcurrentRenders) {
    throw new Error("BROWSER_CONCURRENCY_LIMIT");
  }
  state.activeBrowserRenders += 1;
  let browser: Browser | undefined;
  try {
    const result = await withTimeout(
      (async () => {
        browser = await deps.launchBrowser(env.BROWSER as unknown as BrowserWorker, {
          guardrails: { allowedDomains: [] },
        });
        const page = await browser.newPage();
        return await renderCardInPage(page, profile, assets);
      })(),
      BROWSER_RENDER_TIMEOUT_MS,
      "Browser card render timed out",
    );
    return result;
  } finally {
    state.activeBrowserRenders = Math.max(0, state.activeBrowserRenders - 1);
    if (browser) {
      await withTimeout(
        browser.close().catch(() => {}),
        BROWSER_CLOSE_TIMEOUT_MS,
        "Browser close timed out",
      ).catch(() => {});
    }
  }
}

type PreviousCachedCard = {
  bytes: Uint8Array;
  contentHash: string;
};

export function createProfileImageHandler(
  overrides: Partial<ProfileImageDependencies> = {},
): (request: Request, env: ProfileImageEnv, ctx: ExecutionContext) => Promise<Response> {
  const deps: ProfileImageDependencies = { ...defaultDependencies, ...overrides };
  const state: IsolateState = overrides && Object.keys(overrides).length > 0
    ? { activeBrowserRenders: 0, recentRevalidations: new Map() }
    : defaultIsolateState;

  async function renderOrReuseCard(
    identity: ProfileIdentity,
    env: ProfileImageEnv,
    ctx: ExecutionContext,
    previous: PreviousCachedCard | undefined,
    edgeCacheKey: Request,
    r2Key: string,
    isBackground: boolean,
  ): Promise<{ bytes: Uint8Array; etag?: string; cacheControl: string; cacheStatus: string }> {
    syncBackendEnv(env);
    const profile = await deps.loadProfile(identity, { includeAnalytics: true, includeBattles: false });
    const now = deps.now();
    const contentHash = await computeProfileContentHash(profile, RENDERER_BUNDLE_HASH, new Date(now));
    const etag = formatEtag(contentHash);
    const edgeCache = await deps.getEdgeCache();

    // Content-hash short-circuit: stats and date stamp did not change, so skip Browser Run entirely.
    if (previous && previous.contentHash === contentHash) {
      const refreshWrites = Promise.allSettled([
        putR2Card(env.CARDS, r2Key, previous.bytes, contentHash, now),
        putEdgeCache(edgeCache, edgeCacheKey, previous.bytes, etag, profileImageCacheControl),
      ]);
      if (isBackground) await refreshWrites;
      else ctx.waitUntil(refreshWrites);
      return {
        bytes: previous.bytes,
        etag,
        cacheControl: profileImageCacheControl,
        cacheStatus: "revalidated-unchanged",
      };
    }

    // Fetch and validate all artwork in the Worker before opening any Browser Run session.
    const artwork = await prefetchProfileArtwork(profile, env, ctx, deps);
    const rendered = await renderProfileWithBrowserRun(profile, artwork.assets, env, deps, state);
    const isDegraded = artwork.degraded || !rendered.fontLoaded;

    if (isDegraded) {
      // Never write degraded fallback artwork or missing-font cards into R2 or Edge Cache.
      return {
        bytes: rendered.bytes,
        cacheControl: "no-store",
        cacheStatus: "bypass-degraded",
      };
    }

    const persistWrites = Promise.allSettled([
      putR2Card(env.CARDS, r2Key, rendered.bytes, contentHash, now),
      putEdgeCache(edgeCache, edgeCacheKey, rendered.bytes, etag, profileImageCacheControl),
    ]);
    if (isBackground) await persistWrites;
    else ctx.waitUntil(persistWrites);

    return {
      bytes: rendered.bytes,
      etag,
      cacheControl: profileImageCacheControl,
      cacheStatus: isBackground ? "revalidated-rendered" : "miss",
    };
  }

  return async function handleProfileImage(
    request: Request,
    env: ProfileImageEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" },
      });
    }

    if (request.url.length > MAX_REQUEST_URL_LENGTH) {
      return new Response(request.method === "HEAD" ? null : "Invalid player tag", {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      });
    }

    let url: URL;
    try {
      url = new URL(request.url);
    } catch {
      return new Response(request.method === "HEAD" ? null : "Invalid player tag", {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      });
    }

    if (url.pathname !== "/api/profile-image") {
      return new Response(request.method === "HEAD" ? null : "Not found", {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const identity = profileIdentity(url);
    if (!identity) {
      return new Response(request.method === "HEAD" ? null : "Invalid player tag", {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const edgeCache = await deps.getEdgeCache();
    const edgeCacheKey = new Request(canonicalProfileImageUrl(identity), { method: "GET" });
    const r2Key = profileCardR2Key(identity);
    const now = deps.now();

    // Tier 0: Cloudflare per-PoP Edge Cache (free, zero R2/Convex/Browser cost).
    if (edgeCache) {
      try {
        const edgeHit = await edgeCache.match(edgeCacheKey);
        if (edgeHit && edgeHit.status === 200) {
          const etag = edgeHit.headers.get("etag") ?? undefined;
          const cacheControl = edgeHit.headers.get("cache-control") ?? profileImageCacheControl;
          if (etag && matchesIfNoneMatch(request, etag)) {
            await edgeHit.body?.cancel?.().catch(() => {});
            return notModifiedResponse(etag, cacheControl, "edge-hit");
          }
          if (request.method === "HEAD") {
            await edgeHit.body?.cancel?.().catch(() => {});
            const headers = new Headers(edgeHit.headers);
            headers.set("X-Card-Cache", "edge-hit");
            return new Response(null, { status: 200, headers });
          }
          const headers = new Headers(edgeHit.headers);
          headers.set("X-Card-Cache", "edge-hit");
          return new Response(edgeHit.body, { status: 200, headers });
        }
      } catch {
        // Continue to R2 on Edge Cache read failure.
      }
    }

    // HEAD never triggers Convex lookups or Browser Run renders.
    if (request.method === "HEAD") {
      try {
        const head = await env.CARDS.head(r2Key);
        const meta = parseCardMetadata(head?.customMetadata);
        if (head && meta && now < meta.staleUntil && head.httpMetadata?.contentType === "image/png") {
          const etag = formatEtag(meta.contentHash);
          const isFresh = now < meta.freshUntil;
          const cacheControl = isFresh
            ? freshCacheControl((meta.freshUntil - now) / 1000)
            : `public, max-age=60, s-maxage=${STALE_EDGE_SHIELD_SECONDS}, stale-while-revalidate=${STALE_TTL_SECONDS}`;
          const cacheStatus = isFresh ? "r2-hit" : "r2-stale";
          if (matchesIfNoneMatch(request, etag)) {
            return notModifiedResponse(etag, cacheControl, cacheStatus);
          }
          return createPngResponse(null, {
            cacheControl,
            cacheStatus,
            etag,
            contentLength: head.size,
          });
        }
      } catch {
        // Fall back to static metadata-only HEAD response.
      }
      return createPngResponse(null, {
        cacheControl: profileImageCacheControl,
        cacheStatus: "head-metadata",
      });
    }

    // Tier 1: R2 cross-PoP shared card cache.
    let expiredEntry: PreviousCachedCard | undefined;
    try {
      const object = await env.CARDS.get(r2Key);
      if (object) {
        const meta = parseCardMetadata(object.customMetadata);
        const isPngObject = object.httpMetadata?.contentType === "image/png" && object.size >= 1024;
        if (meta && isPngObject) {
          const etag = formatEtag(meta.contentHash);
          if (now < meta.freshUntil) {
            const remainingFreshSeconds = Math.max(1, Math.floor((meta.freshUntil - now) / 1000));
            const cacheControl = freshCacheControl(remainingFreshSeconds);
            if (matchesIfNoneMatch(request, etag)) {
              await object.body?.cancel?.().catch(() => {});
              return notModifiedResponse(etag, cacheControl, "r2-hit");
            }
            const bytes = new Uint8Array(await object.arrayBuffer());
            if (hasPngMagic(bytes)) {
              ctx.waitUntil(putEdgeCache(edgeCache, edgeCacheKey, bytes, etag, cacheControl));
              return createPngResponse(bytes, {
                cacheControl,
                cacheStatus: "r2-hit",
                etag,
              });
            }
          } else if (now < meta.staleUntil) {
            const bytes = new Uint8Array(await object.arrayBuffer());
            if (hasPngMagic(bytes)) {
              const shieldCacheControl = `public, max-age=60, s-maxage=${STALE_EDGE_SHIELD_SECONDS}, stale-while-revalidate=${STALE_TTL_SECONDS}`;
              const dedupeKey = `${identity.game}:${identity.tag}`;
              const startRefresh = shouldStartRevalidation(state, dedupeKey, now);
              ctx.waitUntil(
                (async () => {
                  await putEdgeCache(edgeCache, edgeCacheKey, bytes, etag, shieldCacheControl);
                  if (startRefresh) {
                    await renderOrReuseCard(
                      identity,
                      env,
                      ctx,
                      { bytes, contentHash: meta.contentHash },
                      edgeCacheKey,
                      r2Key,
                      true,
                    ).catch(() => {});
                  }
                })(),
              );
              if (matchesIfNoneMatch(request, etag)) {
                return notModifiedResponse(etag, shieldCacheControl, "r2-stale");
              }
              return createPngResponse(bytes, {
                cacheControl: shieldCacheControl,
                cacheStatus: "r2-stale",
                etag,
              });
            }
          } else {
            // Past SWR window: never serve blindly, but retain bytes for content-hash reuse if data is unchanged.
            const bytes = new Uint8Array(await object.arrayBuffer());
            if (hasPngMagic(bytes)) {
              expiredEntry = { bytes, contentHash: meta.contentHash };
            }
          }
        } else {
          await object.body?.cancel?.().catch(() => {});
        }
      }
    } catch {
      // Treat R2 read errors as a cache miss and continue cleanly.
    }

    // Tier 2: Synchronous profile load + content-hash reuse or Browser Run render.
    try {
      const outcome = await renderOrReuseCard(identity, env, ctx, expiredEntry, edgeCacheKey, r2Key, false);
      if (outcome.etag && matchesIfNoneMatch(request, outcome.etag)) {
        return notModifiedResponse(outcome.etag, outcome.cacheControl, outcome.cacheStatus);
      }
      return createPngResponse(outcome.bytes, outcome);
    } catch (error) {
      if (error instanceof Error && error.message === "BROWSER_CONCURRENCY_LIMIT") {
        return unavailableResponse(5);
      }
      return unavailableResponse();
    }
  };
}

/** Cloudflare Worker handler for GET/HEAD /api/profile-image with Edge + R2 + content-hash caching. */
export const profileImage = createProfileImageHandler();
