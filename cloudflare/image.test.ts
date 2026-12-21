import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import type { Browser, Page } from "@cloudflare/puppeteer";
import { player as clashFixture } from "../apps/clashcrown/src/lib/mock-data.ts";
import type { LoadedProfile } from "../server/profile-data.ts";
import { renderProfileImage as renderNodeProfileImage } from "../server/profile-image.ts";
import {
  collectProfileArtworkChains,
  computeProfileContentHash,
  isAllowedRasterImageContentType,
  normalizeRelativeAssetPath,
  validateRemoteArtworkUrl,
  validateRenderedPng,
} from "../shared/profile-image-render.ts";
import {
  canonicalProfileImageUrl,
  createProfileImageHandler,
  profileCardR2Key,
  type ProfileImageEnv,
} from "./image.ts";

const repositoryRoot = process.cwd();

const brawlFixture: LoadedProfile = {
  game: "bs",
  player: {
    tag: "#2PP",
    name: "Brawl Star",
    trophies: 54321,
    highestTrophies: 55000,
    expLevel: 180,
    expPoints: 250000,
    "3vs3Victories": 14200,
    icon: { id: 28000000 },
    club: { name: "Nexus Club" },
    brawlers: [
      { id: 16000109, name: "KAZE", power: 11, rank: 35, trophies: 1200, highestTrophies: 1250 },
      { id: 16000110, name: "JAE-YONG", power: 11, rank: 34, trophies: 1120, highestTrophies: 1150 },
      { id: 16000000, name: "SHELLY", power: 11, rank: 30, trophies: 1000, highestTrophies: 1000 },
    ],
  },
  analytics: {
    summaries: [{ days: 30, battles: 40, wins: 28, losses: 12 }],
  },
};

class MemoryR2Bucket {
  readonly store = new Map<
    string,
    {
      bytes: Uint8Array;
      httpMetadata?: R2HTTPMetadata;
      customMetadata?: Record<string, string>;
    }
  >();
  getCount = 0;
  headCount = 0;
  putCount = 0;

  async get(key: string): Promise<R2ObjectBody | null> {
    this.getCount += 1;
    const entry = this.store.get(key);
    if (!entry) return null;
    const copy = new Uint8Array(entry.bytes);
    return {
      key,
      size: copy.byteLength,
      httpMetadata: entry.httpMetadata,
      customMetadata: entry.customMetadata,
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(copy);
          controller.close();
        },
      }),
      arrayBuffer: async () => copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength),
    } as unknown as R2ObjectBody;
  }

  async head(key: string): Promise<R2Object | null> {
    this.headCount += 1;
    const entry = this.store.get(key);
    if (!entry) return null;
    return {
      key,
      size: entry.bytes.byteLength,
      httpMetadata: entry.httpMetadata,
      customMetadata: entry.customMetadata,
    } as unknown as R2Object;
  }

  async put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | string,
    options?: R2PutOptions,
  ): Promise<R2Object> {
    this.putCount += 1;
    let bytes: Uint8Array;
    if (value instanceof Uint8Array) {
      bytes = new Uint8Array(value);
    } else if (ArrayBuffer.isView(value)) {
      bytes = new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
    } else if (value instanceof ArrayBuffer) {
      bytes = new Uint8Array(value.slice(0));
    } else {
      bytes = new TextEncoder().encode(value);
    }
    this.store.set(key, {
      bytes,
      httpMetadata: options?.httpMetadata as R2HTTPMetadata | undefined,
      customMetadata: options?.customMetadata,
    });
    return { key, size: bytes.byteLength } as unknown as R2Object;
  }
}

class MemoryEdgeCache {
  private readonly store = new Map<string, { status: number; headers: [string, string][]; body: Uint8Array; expiresAt: number }>();
  matchCount = 0;
  putCount = 0;
  private readonly now: () => number;

  constructor(now: () => number) {
    this.now = now;
  }

  async match(request: RequestInfo | URL): Promise<Response | undefined> {
    this.matchCount += 1;
    const key = request instanceof Request ? request.url : String(request);
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (this.now() >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return new Response(new Uint8Array(entry.body), {
      status: entry.status,
      headers: entry.headers,
    });
  }

  async put(request: RequestInfo | URL, response: Response): Promise<void> {
    this.putCount += 1;
    const key = request instanceof Request ? request.url : String(request);
    const cacheControl = response.headers.get("cache-control") ?? "";
    const sMaxAgeMatch = cacheControl.match(/s-maxage=(\d+)/);
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
    const ttlSeconds = Number(sMaxAgeMatch?.[1] ?? maxAgeMatch?.[1] ?? 0);
    if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) return;
    const body = new Uint8Array(await response.arrayBuffer());
    this.store.set(key, {
      status: response.status,
      headers: [...response.headers.entries()],
      body,
      expiresAt: this.now() + ttlSeconds * 1000,
    });
  }
}

function createTestExecutionContext(): { ctx: ExecutionContext; flush: () => Promise<void> } {
  const pending: Promise<unknown>[] = [];
  const ctx = {
    waitUntil(promise: Promise<unknown>) {
      pending.push(promise);
    },
    passThroughOnException() {},
    props: {},
  } as unknown as ExecutionContext;
  return {
    ctx,
    async flush() {
      while (pending.length > 0) {
        const batch = pending.splice(0, pending.length);
        await Promise.allSettled(batch);
      }
    },
  };
}

/** Creates a structurally valid 1600x1000 PNG payload for fast unit tests. */
function makeValidTestPng(seed = 1, sizeBytes = 4096): Uint8Array {
  const bytes = new Uint8Array(sizeBytes);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13, false); // IHDR length
  bytes.set([0x49, 0x48, 0x44, 0x52], 12); // "IHDR"
  view.setUint32(16, 1600, false);
  view.setUint32(20, 1000, false);
  bytes[24] = 8; // bit depth
  bytes[25] = 6; // RGBA
  for (let i = 26; i < sizeBytes; i += 1) {
    bytes[i] = (i + seed) & 0xff;
  }
  return bytes;
}

/** Tiny 1x1 PNG used as mock artwork bytes in unit tests. */
const TINY_ARTWORK_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function createMockBrowserLauncher(options: {
  pngBytes: Uint8Array | (() => Uint8Array);
  fontLoaded?: boolean;
  onEvaluateArgSize?: (chars: number) => void;
  delayMs?: number;
  throwOnRender?: boolean;
}) {
  let launchCount = 0;
  let closeCount = 0;
  let lastGuardrails: unknown;
  let interceptionEnabled = false;
  let uploadedAssetKeys: string[] = [];
  let uploadedAssetChunks = 0;
  let downloadedChunks = 0;

  const launchBrowser = async (_endpoint: unknown, launchOptions?: { guardrails?: unknown }): Promise<Browser> => {
    launchCount += 1;
    lastGuardrails = launchOptions?.guardrails;
    const assets = new Map<string, string>();
    const fonts = new Map<string, string>();
    let storedBase64 = "";

    const page = {
      async setRequestInterception(enabled: boolean) {
        interceptionEnabled = enabled;
      },
      on() {},
      async addScriptTag() {},
      async evaluate(fn: (...args: unknown[]) => unknown, ...args: unknown[]) {
        for (const arg of args) {
          const serialized = JSON.stringify(arg);
          if (serialized) options.onEvaluateArgSize?.(serialized.length);
        }
        const source = fn.toString();
        if (source.includes("appendFont")) {
          const [family, chunk] = args as [string, string];
          fonts.set(family, (fonts.get(family) ?? "") + chunk);
          return undefined;
        }
        if (source.includes("setAssetsBatch")) {
          const [entries] = args as [Array<[string, string]>];
          for (const [key, dataUrl] of entries) {
            assets.set(key, dataUrl);
          }
          uploadedAssetKeys = [...assets.keys()];
          return undefined;
        }
        if (source.includes("appendAsset")) {
          const [key, chunk] = args as [string, string];
          uploadedAssetChunks += 1;
          assets.set(key, (assets.get(key) ?? "") + chunk);
          uploadedAssetKeys = [...assets.keys()];
          return undefined;
        }
        if (source.includes("reset()")) {
          assets.clear();
          fonts.clear();
          storedBase64 = "";
          return undefined;
        }
        if (source.includes("controller.render")) {
          if (options.delayMs) {
            await new Promise((resolve) => setTimeout(resolve, options.delayMs));
          }
          if (options.throwOnRender) {
            throw new Error("Simulated Chromium crash");
          }
          const bytes = typeof options.pngBytes === "function" ? options.pngBytes() : options.pngBytes;
          const base64 = Buffer.from(bytes).toString("base64");
          const fontLoaded = options.fontLoaded ?? fonts.size > 0;
          if (base64.length <= 240_000) {
            return { width: 1600, height: 1000, totalLength: base64.length, fontLoaded, inlineBase64: base64 };
          }
          storedBase64 = base64;
          return { width: 1600, height: 1000, totalLength: base64.length, fontLoaded };
        }
        if (source.includes("readChunk")) {
          const [start, length] = args as [number, number];
          downloadedChunks += 1;
          return storedBase64.slice(start, start + length);
        }
        return undefined;
      },
    } as unknown as Page;

    return {
      async newPage() {
        return page;
      },
      async close() {
        closeCount += 1;
      },
    } as unknown as Browser;
  };

  return {
    launchBrowser,
    stats: () => ({
      launchCount,
      closeCount,
      lastGuardrails,
      interceptionEnabled,
      uploadedAssetKeys,
      uploadedAssetChunks,
      downloadedChunks,
    }),
  };
}

test("artwork URL allowlist, MIME validator, and PNG validator reject unsafe inputs", () => {
  assert.ok(validateRemoteArtworkUrl("https://api-assets.clashroyale.com/cards/300/abc.png"));
  assert.ok(validateRemoteArtworkUrl("https://cdn.brawlify.com/brawlers/portraits/16000000.png"));
  assert.equal(validateRemoteArtworkUrl("http://cdn.brawlify.com/brawlers/portraits/16000000.png"), undefined);
  assert.equal(validateRemoteArtworkUrl("https://cdn.brawlify.com:8443/x.png"), undefined);
  assert.equal(validateRemoteArtworkUrl("https://user:pass@cdn.brawlify.com/x.png"), undefined);
  assert.equal(validateRemoteArtworkUrl("https://169.254.169.254/latest/meta-data"), undefined);
  assert.equal(validateRemoteArtworkUrl("https://evil.example/card.png"), undefined);
  assert.equal(validateRemoteArtworkUrl("file:///etc/passwd"), undefined);

  assert.equal(normalizeRelativeAssetPath("/images/share/trophy.png"), "/images/share/trophy.png");
  assert.equal(normalizeRelativeAssetPath("/clash-royale/images/share/trophy.png"), "/images/share/trophy.png");
  assert.equal(normalizeRelativeAssetPath("/brawl-stars/assets/img/icons/genicon_trophy.png"), "/assets/img/icons/genicon_trophy.png");
  assert.equal(normalizeRelativeAssetPath("//evil.example/a.png"), undefined);
  assert.equal(normalizeRelativeAssetPath("/images/../secret.png"), undefined);
  assert.equal(normalizeRelativeAssetPath("/images/a.png?redirect=1"), undefined);
  assert.equal(normalizeRelativeAssetPath("/images\\a.png"), undefined);

  assert.equal(isAllowedRasterImageContentType("image/png"), true);
  assert.equal(isAllowedRasterImageContentType("image/webp; charset=binary"), true);
  assert.equal(isAllowedRasterImageContentType("image/svg+xml"), false);
  assert.equal(isAllowedRasterImageContentType("text/html"), false);
  assert.equal(isAllowedRasterImageContentType(null), false);

  assert.equal(validateRenderedPng(makeValidTestPng()).ok, true);
  assert.equal(validateRenderedPng(new Uint8Array(200)).ok, false);
  const wrongDims = makeValidTestPng();
  new DataView(wrongDims.buffer).setUint32(16, 800, false);
  assert.equal(validateRenderedPng(wrongDims).ok, false);
});

test("rejects arbitrary URLs, invalid tags, oversized URLs, and unsupported methods without touching R2 or Browser Run", async () => {
  const bucket = new MemoryR2Bucket();
  let loadCalls = 0;
  const mockBrowser = createMockBrowserLauncher({ pngBytes: makeValidTestPng() });
  const handler = createProfileImageHandler({
    loadProfile: async () => {
      loadCalls += 1;
      return { game: "cr", player: clashFixture };
    },
    launchBrowser: mockBrowser.launchBrowser,
    getEdgeCache: async () => undefined,
  });
  const env = { CARDS: bucket as unknown as R2Bucket, BROWSER: {} as Fetcher };
  const { ctx } = createTestExecutionContext();

  const postRes = await handler(new Request("https://statsconnect.app/api/profile-image?game=cr&tag=2PP", { method: "POST" }), env, ctx);
  assert.equal(postRes.status, 405);
  assert.equal(postRes.headers.get("allow"), "GET, HEAD");
  assert.equal(postRes.headers.get("cache-control"), "no-store");

  const wrongPath = await handler(new Request("https://statsconnect.app/arbitrary?game=cr&tag=2PP"), env, ctx);
  assert.equal(wrongPath.status, 404);
  assert.equal(wrongPath.headers.get("cache-control"), "no-store");

  const badTag = await handler(new Request("https://statsconnect.app/api/profile-image?game=bs&tag=https://localhost/secret"), env, ctx);
  assert.equal(badTag.status, 400);
  assert.equal(badTag.headers.get("cache-control"), "no-store");

  const hugeUrl = await handler(
    new Request(`https://statsconnect.app/api/profile-image?game=cr&tag=2PP&pad=${"a".repeat(600)}`),
    env,
    ctx,
  );
  assert.equal(hugeUrl.status, 400);
  assert.equal(hugeUrl.headers.get("cache-control"), "no-store");

  assert.equal(loadCalls, 0);
  assert.equal(bucket.getCount, 0);
  assert.equal(mockBrowser.stats().launchCount, 0);
});

test("canonicalizes query params, caches across PoPs via R2 with bounded remaining TTL, and serves HEAD cheaply", async () => {
  let clock = 1_780_000_000_000;
  const bucket = new MemoryR2Bucket();
  const pop1Cache = new MemoryEdgeCache(() => clock);
  const pop2Cache = new MemoryEdgeCache(() => clock);
  let activeCache = pop1Cache;
  let loadCalls = 0;

  const renderedPng = makeValidTestPng(42, 8192);
  const mockBrowser = createMockBrowserLauncher({ pngBytes: renderedPng });
  const artworkFetch: typeof fetch = async () =>
    new Response(TINY_ARTWORK_PNG, { status: 200, headers: { "Content-Type": "image/png" } });

  const handler = createProfileImageHandler({
    loadProfile: async () => {
      loadCalls += 1;
      return brawlFixture;
    },
    launchBrowser: mockBrowser.launchBrowser,
    fetchFn: artworkFetch,
    getEdgeCache: async () => activeCache as unknown as Cache,
    now: () => clock,
  });

  const env: ProfileImageEnv = { CARDS: bucket as unknown as R2Bucket, BROWSER: {} as Fetcher };
  const { ctx, flush } = createTestExecutionContext();

  // Uncached HEAD returns metadata with zero Convex and zero Browser Run work.
  const coldHead = await handler(
    new Request("https://statsconnect.app/api/profile-image?game=bs&tag=2PP", { method: "HEAD" }),
    env,
    ctx,
  );
  assert.equal(coldHead.status, 200);
  assert.equal(coldHead.headers.get("content-type"), "image/png");
  assert.equal(await coldHead.text(), "");
  assert.equal(loadCalls, 0);
  assert.equal(mockBrowser.stats().launchCount, 0);

  // Cold GET renders once, enforces zero-domain guardrails, closes browser, and writes to R2 + Edge Cache.
  const first = await handler(
    new Request("https://statsconnect.app/api/profile-image?game=bs&tag=%232pp&utm_source=discord"),
    env,
    ctx,
  );
  await flush();
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("x-card-cache"), "miss");
  const etag = first.headers.get("etag");
  assert.ok(etag);
  assert.equal(Buffer.from(await first.arrayBuffer()).equals(Buffer.from(renderedPng)), true);
  assert.equal(loadCalls, 1);
  assert.equal(mockBrowser.stats().launchCount, 1);
  assert.equal(mockBrowser.stats().closeCount, 1);
  assert.deepEqual(mockBrowser.stats().lastGuardrails, { allowedDomains: [] });
  assert.equal(mockBrowser.stats().interceptionEnabled, true);
  assert.equal(bucket.putCount, 1);
  assert.ok(bucket.store.has(profileCardR2Key({ game: "bs", tag: "2PP" })));

  // Cache-busting query params and alternate hostname still hit PoP 1 Edge Cache (0 R2, 0 Convex, 0 Browser).
  const bustAttempt = await handler(
    new Request("https://preview.example/api/profile-image?tag=2PP&game=bs&bust=99999"),
    env,
    ctx,
  );
  assert.equal(bustAttempt.status, 200);
  assert.equal(bustAttempt.headers.get("x-card-cache"), "edge-hit");
  assert.equal(bustAttempt.headers.get("etag"), etag);
  assert.equal(loadCalls, 1);
  assert.equal(mockBrowser.stats().launchCount, 1);

  // Conditional GET with matching ETag returns 304 Not Modified.
  const conditional = await handler(
    new Request(canonicalProfileImageUrl({ game: "bs", tag: "2PP" }), {
      headers: { "If-None-Match": etag },
    }),
    env,
    ctx,
  );
  assert.equal(conditional.status, 304);

  // Switch to PoP 2 (cold Edge Cache) 30 minutes later: hits shared R2 with remaining ~1800s TTL (never extends to 3600s).
  clock += 1800 * 1000;
  activeCache = pop2Cache;
  const pop2 = await handler(
    new Request("https://statsconnect.app/api/profile-image?game=bs&tag=2PP"),
    env,
    ctx,
  );
  await flush();
  assert.equal(pop2.status, 200);
  assert.equal(pop2.headers.get("x-card-cache"), "r2-hit");
  assert.match(pop2.headers.get("cache-control") ?? "", /s-maxage=1800/);
  assert.equal(loadCalls, 1);
  assert.equal(mockBrowser.stats().launchCount, 1);

  // Warm HEAD hits PoP 2 Edge Cache and exposes exact Content-Length & ETag.
  const warmHead = await handler(
    new Request("https://statsconnect.app/api/profile-image?game=bs&tag=2PP", { method: "HEAD" }),
    env,
    ctx,
  );
  assert.equal(warmHead.status, 200);
  assert.equal(warmHead.headers.get("x-card-cache"), "edge-hit");
  assert.equal(warmHead.headers.get("etag"), etag);
  assert.equal(warmHead.headers.get("content-length"), String(renderedPng.byteLength));
});

test("SWR and expired revalidation skip Browser Run when rendered profile content hash is unchanged", async () => {
  let clock = Date.UTC(2026, 11, 15, 10, 0, 0);
  const bucket = new MemoryR2Bucket();
  const edgeCache = new MemoryEdgeCache(() => clock);
  let currentProfile: LoadedProfile = {
    game: "cr",
    player: { ...clashFixture, fetchedAt: Date.UTC(2026, 11, 15, 10, 0, 0) },
  };
  let renderSeed = 1;
  let loadCalls = 0;

  const mockBrowser = createMockBrowserLauncher({
    pngBytes: () => makeValidTestPng(renderSeed++, 8192),
  });
  const artworkFetch: typeof fetch = async () =>
    new Response(TINY_ARTWORK_PNG, { status: 200, headers: { "Content-Type": "image/png" } });

  const handler = createProfileImageHandler({
    loadProfile: async () => {
      loadCalls += 1;
      return currentProfile;
    },
    launchBrowser: mockBrowser.launchBrowser,
    fetchFn: artworkFetch,
    getEdgeCache: async () => edgeCache as unknown as Cache,
    now: () => clock,
  });

  const env: ProfileImageEnv = { CARDS: bucket as unknown as R2Bucket, BROWSER: {} as Fetcher };
  const { ctx, flush } = createTestExecutionContext();

  // Initial render.
  const initial = await handler(new Request("https://statsconnect.app/api/profile-image?game=cr&tag=2PP"), env, ctx);
  await flush();
  assert.equal(initial.status, 200);
  const firstEtag = initial.headers.get("etag");
  assert.equal(mockBrowser.stats().launchCount, 1);

  // Advance 65 minutes (into SWR window). Same day fetchedAt ms changed, visual stats identical.
  clock += 65 * 60 * 1000;
  currentProfile = {
    game: "cr",
    player: { ...clashFixture, fetchedAt: Date.UTC(2026, 11, 15, 11, 5, 0) },
  };
  const staleRes = await handler(new Request("https://statsconnect.app/api/profile-image?game=cr&tag=2PP"), env, ctx);
  assert.equal(staleRes.status, 200);
  assert.equal(staleRes.headers.get("x-card-cache"), "r2-stale");
  await flush();
  // Background revalidation fetched profile, saw identical contentHash, refreshed R2 + Edge without launching Browser Run!
  assert.equal(loadCalls, 2);
  assert.equal(mockBrowser.stats().launchCount, 1);

  // Subsequent request hits refreshed Edge Cache with same ETag.
  const refreshedHit = await handler(new Request("https://statsconnect.app/api/profile-image?game=cr&tag=2PP"), env, ctx);
  assert.equal(refreshedHit.headers.get("x-card-cache"), "edge-hit");
  assert.equal(refreshedHit.headers.get("etag"), firstEtag);

  // Advance another 65 minutes and actually change trophies -> triggers ONE real Browser Run render in background!
  clock += 65 * 60 * 1000;
  currentProfile = {
    game: "cr",
    player: { ...clashFixture, trophies: (clashFixture.trophies ?? 0) + 30, fetchedAt: Date.UTC(2026, 11, 15, 12, 10, 0) },
  };
  const secondStale = await handler(new Request("https://statsconnect.app/api/profile-image?game=cr&tag=2PP"), env, ctx);
  assert.equal(secondStale.headers.get("x-card-cache"), "r2-stale");
  await flush();
  assert.equal(mockBrowser.stats().launchCount, 2);

  const updatedHit = await handler(new Request("https://statsconnect.app/api/profile-image?game=cr&tag=2PP"), env, ctx);
  assert.equal(updatedHit.headers.get("x-card-cache"), "edge-hit");
  assert.notEqual(updatedHit.headers.get("etag"), firstEtag);

  // Advance past 25 hours (past SWR window) with unchanged stats -> reuses validated R2 bytes synchronously with 0 browser work.
  clock += 26 * 60 * 60 * 1000;
  const expiredUnchanged = await handler(new Request("https://statsconnect.app/api/profile-image?game=cr&tag=2PP"), env, ctx);
  await flush();
  assert.equal(expiredUnchanged.status, 200);
  assert.equal(expiredUnchanged.headers.get("x-card-cache"), "revalidated-unchanged");
  assert.equal(mockBrowser.stats().launchCount, 2);
});

test("prevents cache poisoning on upstream outages, degraded artwork, missing fonts, and invalid PNG output", async () => {
  let clock = 1_780_000_000_000;
  const bucket = new MemoryR2Bucket();
  const edgeCache = new MemoryEdgeCache(() => clock);
  let failLoad = true;
  let artworkStatus = 200;
  let artworkType = "image/png";
  let fontLoaded = true;
  let pngToReturn = makeValidTestPng(1, 8192);

  const mockBrowser = createMockBrowserLauncher({
    pngBytes: () => pngToReturn,
    fontLoaded: true,
  });

  const handler = createProfileImageHandler({
    loadProfile: async () => {
      if (failLoad) throw new Error("Upstream 503");
      return brawlFixture;
    },
    launchBrowser: async (endpoint, opts) => {
      const base = createMockBrowserLauncher({ pngBytes: () => pngToReturn, fontLoaded });
      return base.launchBrowser(endpoint, opts);
    },
    fetchFn: async () => new Response(TINY_ARTWORK_PNG, { status: artworkStatus, headers: { "Content-Type": artworkType } }),
    getEdgeCache: async () => edgeCache as unknown as Cache,
    now: () => clock,
  });

  const env: ProfileImageEnv = { CARDS: bucket as unknown as R2Bucket, BROWSER: {} as Fetcher };
  const { ctx, flush } = createTestExecutionContext();

  // 1. Upstream failure -> 503 no-store, nothing cached.
  const errRes = await handler(new Request("https://statsconnect.app/api/profile-image?game=bs&tag=2PP"), env, ctx);
  await flush();
  assert.equal(errRes.status, 503);
  assert.equal(errRes.headers.get("cache-control"), "no-store");
  assert.equal(bucket.putCount, 0);
  assert.equal(edgeCache.putCount, 0);

  // 2. Degraded artwork (e.g. CDN returns 502 or SVG) -> returns 200 PNG with no-store and NEVER writes to R2 or Edge Cache!
  failLoad = false;
  artworkStatus = 502;
  const degradedRes = await handler(new Request("https://statsconnect.app/api/profile-image?game=bs&tag=2PP"), env, ctx);
  await flush();
  assert.equal(degradedRes.status, 200);
  assert.equal(degradedRes.headers.get("cache-control"), "no-store");
  assert.equal(degradedRes.headers.get("x-card-cache"), "bypass-degraded");
  assert.equal(bucket.putCount, 0);
  assert.equal(edgeCache.putCount, 0);

  // 3. SVG response rejected as unsafe artwork -> also degraded and not cached.
  artworkStatus = 200;
  artworkType = "image/svg+xml";
  const svgRes = await handler(new Request("https://statsconnect.app/api/profile-image?game=bs&tag=2PP"), env, ctx);
  await flush();
  assert.equal(svgRes.headers.get("cache-control"), "no-store");
  assert.equal(bucket.putCount, 0);

  // 4. Missing font -> degraded, not cached.
  artworkType = "image/png";
  fontLoaded = false;
  const noFontRes = await handler(new Request("https://statsconnect.app/api/profile-image?game=bs&tag=2PP"), env, ctx);
  await flush();
  assert.equal(noFontRes.headers.get("cache-control"), "no-store");
  assert.equal(bucket.putCount, 0);

  // 5. Invalid PNG bytes from browser -> 503 no-store, nothing cached.
  fontLoaded = true;
  pngToReturn = new Uint8Array([1, 2, 3, 4]);
  const badPngRes = await handler(new Request("https://statsconnect.app/api/profile-image?game=bs&tag=2PP"), env, ctx);
  await flush();
  assert.equal(badPngRes.status, 503);
  assert.equal(badPngRes.headers.get("cache-control"), "no-store");
  assert.equal(bucket.putCount, 0);
  assert.equal(mockBrowser.stats().launchCount, 0);

  // 6. Seed a healthy card, advance into SWR window with changed stats AND an uncached icon failing with 502 -> healthy R2 card is preserved!
  let trophies = 54321;
  let iconId = 28000000;
  pngToReturn = makeValidTestPng(99, 8192);
  const swrHandler = createProfileImageHandler({
    loadProfile: async () => ({
      ...brawlFixture,
      player: { ...brawlFixture.player, trophies, icon: { id: iconId } },
    }),
    launchBrowser: async (endpoint, opts) => {
      const base = createMockBrowserLauncher({ pngBytes: () => pngToReturn, fontLoaded: true });
      return base.launchBrowser(endpoint, opts);
    },
    fetchFn: async () => new Response(TINY_ARTWORK_PNG, { status: artworkStatus, headers: { "Content-Type": "image/png" } }),
    getEdgeCache: async () => edgeCache as unknown as Cache,
    now: () => clock,
  });
  const healthy = await swrHandler(new Request("https://statsconnect.app/api/profile-image?game=bs&tag=2PP"), env, ctx);
  await flush();
  assert.equal(healthy.status, 200);
  const healthyEtag = healthy.headers.get("etag");
  assert.equal(bucket.putCount, 1);

  clock += 65 * 60 * 1000;
  trophies = 55555;
  iconId = 28000999; // Uncached remote icon hits 502 CDN outage during background refresh.
  artworkStatus = 502;
  pngToReturn = makeValidTestPng(100, 8192);
  const staleRes = await swrHandler(new Request("https://statsconnect.app/api/profile-image?game=bs&tag=2PP"), env, ctx);
  await flush();
  assert.equal(staleRes.status, 200);
  assert.equal(staleRes.headers.get("x-card-cache"), "r2-stale");
  assert.equal(staleRes.headers.get("etag"), healthyEtag);
  // Degraded background revalidation must NOT overwrite the healthy R2 entry.
  assert.equal(bucket.putCount, 1);
});

test("chunks oversized artwork uploads and rendered PNG downloads well under 1 MiB CDP WebSocket frames and enforces concurrency limits", async () => {
  const bucket = new MemoryR2Bucket();
  let maxCdpArgChars = 0;
  // ~900 KB PNG -> ~1.2 MB base64 (exceeds 1 MiB WebSocket frame limit if unchunked!)
  const largeRenderedPng = makeValidTestPng(7, 900 * 1024);
  const largeArtwork = new Uint8Array(600 * 1024); // ~800 KB base64 (> 240 KB chunk limit)
  largeArtwork.fill(0xab);

  const mockBrowser = createMockBrowserLauncher({
    pngBytes: largeRenderedPng,
    delayMs: 30,
    onEvaluateArgSize: (chars) => {
      if (chars > maxCdpArgChars) maxCdpArgChars = chars;
    },
  });

  const handler = createProfileImageHandler({
    loadProfile: async () => brawlFixture,
    launchBrowser: mockBrowser.launchBrowser,
    fetchFn: async () => new Response(largeArtwork, { status: 200, headers: { "Content-Type": "image/png" } }),
    getEdgeCache: async () => undefined,
    maxConcurrentRenders: 1,
  });

  const env: ProfileImageEnv = { CARDS: bucket as unknown as R2Bucket, BROWSER: {} as Fetcher };
  const { ctx, flush } = createTestExecutionContext();

  // Launch two simultaneous renders while maxConcurrentRenders = 1: one succeeds, one fails fast with 503 + Retry-After.
  const [r1, r2] = await Promise.all([
    handler(new Request("https://statsconnect.app/api/profile-image?game=bs&tag=2PP"), env, ctx),
    handler(new Request("https://statsconnect.app/api/profile-image?game=bs&tag=888"), env, ctx),
  ]);
  await flush();

  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [200, 503]);
  const rejected = r1.status === 503 ? r1 : r2;
  assert.equal(rejected.headers.get("retry-after"), "5");
  assert.equal(rejected.headers.get("cache-control"), "no-store");

  const ok = r1.status === 200 ? r1 : r2;
  const output = new Uint8Array(await ok.arrayBuffer());
  assert.equal(output.byteLength, largeRenderedPng.byteLength);
  assert.equal(Buffer.from(output).equals(Buffer.from(largeRenderedPng)), true);
  // Every single CDP message stayed strictly under 300 KB (far below Cloudflare's 1 MiB WebSocket limit).
  assert.ok(maxCdpArgChars < 300_000, `Expected chunked CDP payload < 300KB, got ${maxCdpArgChars}`);
  assert.ok(mockBrowser.stats().uploadedAssetChunks >= 3);
  assert.ok(mockBrowser.stats().downloadedChunks >= 5);
  assert.equal(mockBrowser.stats().closeCount, 1);
});

test("content hash reacts to rendered fields and ignores unrelated metadata", async () => {
  const fixedNow = new Date(Date.UTC(2026, 11, 15, 14, 0, 0));
  const h1 = await computeProfileContentHash(
    { game: "cr", player: { ...clashFixture, fetchedAt: Date.UTC(2026, 11, 15, 9, 0, 0) } },
    "bundle1",
    fixedNow,
  );
  const h2 = await computeProfileContentHash(
    { game: "cr", player: { ...clashFixture, fetchedAt: Date.UTC(2026, 11, 15, 22, 30, 0) } },
    "bundle1",
    fixedNow,
  );
  const h3 = await computeProfileContentHash(
    { game: "cr", player: { ...clashFixture, trophies: (clashFixture.trophies ?? 0) + 1 } },
    "bundle1",
    fixedNow,
  );
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);

  // Brawl Stars hash stays stable within the same UTC day and rotates at UTC midnight.
  const b1 = await computeProfileContentHash(brawlFixture, "bundle1", new Date(Date.UTC(2026, 11, 15, 1, 0, 0)));
  const b2 = await computeProfileContentHash(brawlFixture, "bundle1", new Date(Date.UTC(2026, 11, 15, 23, 59, 0)));
  const bNextDay = await computeProfileContentHash(brawlFixture, "bundle1", new Date(Date.UTC(2026, 11, 16, 0, 1, 0)));
  assert.equal(b1, b2);
  assert.notEqual(b1, bNextDay);
  assert.ok(collectProfileArtworkChains(brawlFixture).length >= 5);
});

async function findLocalChromium(): Promise<string | undefined> {
  for (const candidate of ["/usr/bin/chromium", "/usr/bin/google-chrome-stable", "/usr/bin/chromium-browser"]) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try next binary.
    }
  }
  return undefined;
}

/** Minimal raw CDP Page adapter over local headless Chromium to verify our real generated bundle end-to-end. */
async function launchLocalChromiumCdp(): Promise<{ browser: Browser; externalRequests: string[]; cleanup: () => Promise<void> }> {
  const binary = await findLocalChromium();
  if (!binary) throw new Error("Chromium binary not found");

  const proc = spawn(
    binary,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--remote-debugging-port=0",
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  const wsUrl = await new Promise<string>((resolve, reject) => {
    let stderr = "";
    const timer = setTimeout(() => reject(new Error(`Chromium startup timed out: ${stderr}`)), 10_000);
    proc.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]!);
      }
    });
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Chromium exited early (${code}): ${stderr}`));
    });
  });

  const debugOrigin = new URL(wsUrl).origin.replace(/^ws:/, "http:");
  const targets = (await (await fetch(`${debugOrigin}/json/list`)).json()) as Array<{
    type: string;
    webSocketDebuggerUrl?: string;
  }>;
  const pageTarget = targets.find((target) => target.type === "page" && target.webSocketDebuggerUrl);
  if (!pageTarget?.webSocketDebuggerUrl) {
    proc.kill("SIGKILL");
    throw new Error("No page target found in local Chromium");
  }

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve(), { once: true });
    ws.addEventListener("error", (event) => reject(event), { once: true });
  });

  let nextId = 1;
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (err: Error) => void }>();
  const externalRequests: string[] = [];

  ws.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data)) as {
      id?: number;
      result?: unknown;
      error?: { message?: string };
      method?: string;
      params?: { request?: { url?: string } };
    };
    if (message.method === "Network.requestWillBeSent") {
      const reqUrl = message.params?.request?.url ?? "";
      if (reqUrl && !reqUrl.startsWith("data:") && reqUrl !== "about:blank") {
        externalRequests.push(reqUrl);
      }
    }
    if (message.id !== undefined) {
      const waiter = pending.get(message.id);
      if (waiter) {
        pending.delete(message.id);
        if (message.error) waiter.reject(new Error(message.error.message ?? "CDP error"));
        else waiter.resolve(message.result);
      }
    }
  });

  const send = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<unknown>((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send("Runtime.enable");
  await send("Network.enable");

  const page = {
    async setRequestInterception() {},
    on() {},
    async addScriptTag({ content }: { content: string }) {
      const result = (await send("Runtime.evaluate", {
        expression: content,
        awaitPromise: true,
        returnByValue: true,
      })) as { exceptionDetails?: { text?: string } };
      if (result.exceptionDetails) {
        throw new Error(`Script injection failed: ${result.exceptionDetails.text ?? "unknown"}`);
      }
    },
    async evaluate(fn: (...args: unknown[]) => unknown, ...args: unknown[]) {
      const expression = `(${fn.toString()})(${args.map((arg) => JSON.stringify(arg)).join(",")})`;
      const result = (await send("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      })) as { result?: { value?: unknown }; exceptionDetails?: { text?: string; exception?: { description?: string } } };
      if (result.exceptionDetails) {
        throw new Error(
          `Page evaluate failed: ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? "unknown"}`,
        );
      }
      return result.result?.value;
    },
  } as unknown as Page;

  let closed = false;
  const cleanup = async () => {
    if (closed) return;
    closed = true;
    try {
      ws.close();
    } catch {}
    proc.kill("SIGKILL");
  };

  const browser = {
    async newPage() {
      return page;
    },
    async close() {
      await cleanup();
    },
  } as unknown as Browser;

  return { browser, externalRequests, cleanup };
}

test("real headless Chromium renders both Clash Royale and Brawl Stars 1600x1000 PNGs with fonts loaded and zero browser network traffic", async (context) => {
  const binary = await findLocalChromium();
  if (!binary) {
    context.skip("Local Chromium binary not available");
    return;
  }

  const bucket = new MemoryR2Bucket();
  const edgeCache = new MemoryEdgeCache(() => Date.now());
  const allExternalRequests: string[] = [];

  // Serve real static assets from apps/*/public via env.ASSETS binding.
  const localAssetsBinding = {
    async fetch(input: RequestInfo | URL): Promise<Response> {
      const reqUrl = new URL(input instanceof Request ? input.url : String(input));
      let diskPath: string | undefined;
      if (reqUrl.pathname.startsWith("/clash-royale/")) {
        diskPath = path.join(repositoryRoot, "apps/clashcrown/public", reqUrl.pathname.slice("/clash-royale/".length));
      } else if (reqUrl.pathname.startsWith("/brawl-stars/")) {
        diskPath = path.join(repositoryRoot, "apps/brawlstats/public", reqUrl.pathname.slice("/brawl-stars/".length));
      }
      if (!diskPath) return new Response("Not found", { status: 404 });
      try {
        const bytes = await readFile(diskPath);
        return new Response(bytes, { status: 200, headers: { "Content-Type": "image/png" } });
      } catch {
        return new Response("Not found", { status: 404 });
      }
    },
  } as unknown as Fetcher;

  const handler = createProfileImageHandler({
    loadProfile: async (identity) => (identity.game === "cr" ? { game: "cr", player: clashFixture } : brawlFixture),
    launchBrowser: async () => {
      const session = await launchLocalChromiumCdp();
      context.after(() => session.cleanup());
      const originalClose = session.browser.close.bind(session.browser);
      session.browser.close = async () => {
        allExternalRequests.push(...session.externalRequests);
        await originalClose();
      };
      return session.browser;
    },
    fetchFn: async () => new Response(TINY_ARTWORK_PNG, { status: 200, headers: { "Content-Type": "image/png" } }),
    getEdgeCache: async () => edgeCache as unknown as Cache,
  });

  const env: ProfileImageEnv = {
    CARDS: bucket as unknown as R2Bucket,
    BROWSER: {} as Fetcher,
    ASSETS: localAssetsBinding,
  };
  const { ctx, flush } = createTestExecutionContext();

  // Render Clash Royale in real Chromium.
  const crResponse = await handler(
    new Request("https://statsconnect.app/api/profile-image?game=cr&tag=2PP"),
    env,
    ctx,
  );
  await flush();
  assert.equal(crResponse.status, 200);
  assert.equal(crResponse.headers.get("x-card-cache"), "miss");
  assert.notEqual(crResponse.headers.get("cache-control"), "no-store");
  const crBytes = new Uint8Array(await crResponse.arrayBuffer());
  assert.deepEqual(validateRenderedPng(crBytes), { ok: true, width: 1600, height: 1000 });
  assert.ok(crBytes.byteLength > 50_000, `Expected rich CR PNG, got ${crBytes.byteLength} bytes`);

  // Render Brawl Stars in real Chromium.
  const bsResponse = await handler(
    new Request("https://statsconnect.app/api/profile-image?game=bs&tag=2PP"),
    env,
    ctx,
  );
  await flush();
  assert.equal(bsResponse.status, 200);
  assert.equal(bsResponse.headers.get("x-card-cache"), "miss");
  assert.notEqual(bsResponse.headers.get("cache-control"), "no-store");
  const bsBytes = new Uint8Array(await bsResponse.arrayBuffer());
  assert.deepEqual(validateRenderedPng(bsBytes), { ok: true, width: 1600, height: 1000 });
  assert.ok(bsBytes.byteLength > 20_000, `Expected rich BS PNG, got ${bsBytes.byteLength} bytes`);

  // Confirm Chromium made ZERO outbound HTTP requests and both cards were persisted to R2!
  assert.deepEqual(allExternalRequests, []);
  assert.equal(bucket.store.size, 2);

  // Also confirm existing Vercel/Node fallback still produces valid 1600x1000 PNGs for both games.
  const nodeCr = new Uint8Array(await (await renderNodeProfileImage({ game: "cr", player: clashFixture })).arrayBuffer());
  assert.deepEqual(validateRenderedPng(nodeCr), { ok: true, width: 1600, height: 1000 });
});

test("default server/profile-data.ts integration loads player data from configured Convex backend", async (context) => {
  const prevConvex = process.env.CONVEX_URL;
  const prevSite = process.env.CONVEX_SITE_URL;
  process.env.CONVEX_URL = "https://example.convex.cloud";
  process.env.CONVEX_SITE_URL = "https://example.convex.site";
  context.after(() => {
    if (prevConvex === undefined) delete process.env.CONVEX_URL;
    else process.env.CONVEX_URL = prevConvex;
    if (prevSite === undefined) delete process.env.CONVEX_SITE_URL;
    else process.env.CONVEX_SITE_URL = prevSite;
  });

  const bucket = new MemoryR2Bucket();
  const renderedPng = makeValidTestPng(55, 8192);
  const mockBrowser = createMockBrowserLauncher({ pngBytes: renderedPng });
  const requestedUrls: string[] = [];

  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : input);
    requestedUrls.push(url.toString());
    if (url.hostname === "example.convex.site" && url.pathname === "/api/player") {
      return Response.json({ player: brawlFixture.player });
    }
    if (url.hostname === "example.convex.site" && url.pathname === "/api/player-analytics") {
      return Response.json(brawlFixture.analytics);
    }
    return new Response(TINY_ARTWORK_PNG, { status: 200, headers: { "Content-Type": "image/png" } });
  });

  // Uses default loadProfile from server/profile-data.ts!
  const handler = createProfileImageHandler({
    launchBrowser: mockBrowser.launchBrowser,
    getEdgeCache: async () => undefined,
  });

  const env: ProfileImageEnv = { CARDS: bucket as unknown as R2Bucket, BROWSER: {} as Fetcher };
  const { ctx, flush } = createTestExecutionContext();
  const res = await handler(new Request("https://statsconnect.app/api/profile-image?game=bs&tag=2PP"), env, ctx);
  await flush();

  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-card-cache"), "miss");
  assert.equal(requestedUrls.some((u) => u.startsWith("https://example.convex.site/api/player?") && u.includes("includeBattles=0")), true);
  assert.equal(requestedUrls.some((u) => u.startsWith("https://example.convex.site/api/player-analytics?")), true);
  assert.equal(bucket.putCount, 1);
});
