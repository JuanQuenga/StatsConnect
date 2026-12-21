import { createBrawlProfileCard } from "../apps/brawlstats/src/lib/profile-card.ts";
import { createPlayerShareCanvas } from "../apps/clashcrown/src/lib/sharePlayerImage.ts";
import {
  brawlCardNumberFormat,
  brawlCardTranslator,
  normalizeRelativeAssetPath,
  type BrowserRenderSummary,
  type ProfileRenderPayload,
} from "./profile-image-render.ts";
import type { ProfileImageRuntime } from "./profile-image-runtime.ts";

export type { BrowserRenderSummary };

export type BrowserCardRendererController = {
  reset: () => void;
  setAssetsBatch: (entries: Array<[string, string]>) => void;
  appendAsset: (key: string, chunk: string) => void;
  appendFont: (family: string, chunk: string) => void;
  render: (profile: ProfileRenderPayload) => Promise<BrowserRenderSummary>;
  readChunk: (offset: number, length: number) => string;
};

declare global {
  var __statsConnectCardRenderer: BrowserCardRendererController | undefined;
}

const PNG_DATA_URL_PREFIX = "data:image/png;base64,";
const INLINE_BASE64_LIMIT = 240_000;

const assetChunks = new Map<string, string[]>();
const fontChunks = new Map<string, string[]>();
const loadedFonts = new Set<string>();
let renderedPngBase64 = "";

function lookupKey(source: string): string {
  return normalizeRelativeAssetPath(source) ?? source;
}

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeDataUrlImage(dataUrl: string): Promise<HTMLImageElement | undefined> {
  if (!dataUrl.startsWith("data:image/")) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const image = new Image();
    const finish = (result: HTMLImageElement | undefined) => {
      clearTimeout(timeout);
      image.onload = null;
      image.onerror = null;
      resolve(result);
    };
    const timeout = setTimeout(() => finish(undefined), 5000);
    image.onload = () => finish(image.naturalWidth > 0 && image.naturalHeight > 0 ? image : undefined);
    image.onerror = () => finish(undefined);
    image.src = dataUrl;
  });
}

function assembleAssets(): Map<string, string> {
  const assembled = new Map<string, string>();
  for (const [key, chunks] of assetChunks.entries()) {
    assembled.set(key, chunks.length === 1 ? chunks[0]! : chunks.join(""));
  }
  return assembled;
}

const controller: BrowserCardRendererController = {
  reset() {
    assetChunks.clear();
    fontChunks.clear();
    renderedPngBase64 = "";
  },
  setAssetsBatch(entries) {
    for (const [key, dataUrl] of entries) {
      assetChunks.set(lookupKey(key), [dataUrl]);
    }
  },
  appendAsset(key, chunk) {
    const normalized = lookupKey(key);
    const list = assetChunks.get(normalized);
    if (list) list.push(chunk);
    else assetChunks.set(normalized, [chunk]);
  },
  appendFont(family, chunk) {
    const list = fontChunks.get(family);
    if (list) list.push(chunk);
    else fontChunks.set(family, [chunk]);
  },
  async render(profile) {
    const assets = assembleAssets();
    let fontLoaded = false;

    const runtime: ProfileImageRuntime = {
      assetUrl: (source) => source,
      async loadImage(source) {
        if (!source) return undefined;
        const dataUrl = assets.get(lookupKey(source)) ?? assets.get(source);
        if (!dataUrl) return undefined;
        return decodeDataUrlImage(dataUrl);
      },
      async loadFont(_source, family, weight) {
        const cacheKey = `${family}:${weight ?? ""}`;
        if (loadedFonts.has(cacheKey)) {
          fontLoaded = true;
          return;
        }
        const chunks = fontChunks.get(family);
        if (!chunks || chunks.length === 0) return;
        const base64 = chunks.length === 1 ? chunks[0]! : chunks.join("");
        const bytes = base64ToUint8Array(base64);
        const face = new FontFace(family, bytes, weight ? { weight } : {});
        document.fonts.add(await face.load());
        await document.fonts.ready;
        loadedFonts.add(cacheKey);
        fontLoaded = true;
      },
      createCanvas(width, height) {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        return canvas;
      },
    };

    try {
      const canvas =
        profile.game === "cr"
          ? await createPlayerShareCanvas(profile.player, runtime)
          : await createBrawlProfileCard(
              {
                player: profile.player,
                analytics: profile.analytics,
                t: brawlCardTranslator,
                number: brawlCardNumberFormat,
              },
              runtime,
            );
      const dataUrl = canvas.toDataURL("image/png");
      if (!dataUrl.startsWith(PNG_DATA_URL_PREFIX)) {
        throw new Error("Canvas failed to encode PNG");
      }
      const base64 = dataUrl.slice(PNG_DATA_URL_PREFIX.length);
      if (base64.length <= INLINE_BASE64_LIMIT) {
        renderedPngBase64 = "";
        return {
          width: canvas.width,
          height: canvas.height,
          totalLength: base64.length,
          fontLoaded,
          inlineBase64: base64,
        };
      }
      renderedPngBase64 = base64;
      return {
        width: canvas.width,
        height: canvas.height,
        totalLength: base64.length,
        fontLoaded,
      };
    } finally {
      assetChunks.clear();
      fontChunks.clear();
    }
  },
  readChunk(offset, length) {
    const slice = renderedPngBase64.slice(offset, offset + length);
    if (offset + length >= renderedPngBase64.length) {
      renderedPngBase64 = "";
    }
    return slice;
  },
};

globalThis.__statsConnectCardRenderer = controller;
