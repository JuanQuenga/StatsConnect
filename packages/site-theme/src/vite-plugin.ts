/// <reference path="./wawoff2.d.ts" />
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type sharpType from "sharp";
import type { Plugin } from "vite";
import { gameSites, games, type ArtSlot, type GameId } from "./games.ts";
import { currentSeason } from "./seasons/current.ts";
import type { Season } from "./seasons/types.ts";
import { artPath, brandPath, generateSkinsCss } from "./skins-css.ts";
import { skins } from "./skins/index.ts";

/** Stylesheet with one `[data-game]` block per game. Import it once per app. */
export const skinsCssModuleId = "virtual:statsconnect-skins.css";
/** JS module exporting the current season's Art Slot and brand URLs for `<img>`/`<picture>`. */
export const seasonArtModuleId = "virtual:statsconnect-season-art";

const sourceDirectory = fileURLToPath(new URL(".", import.meta.url));
const packageRoot = path.resolve(sourceDirectory, "..");
// A path inside src/ (never written to disk) so Vite resolves the CSS's
// relative url()s against src/, hashing and emitting each file in build.
const resolvedSkinsCssId = path.join(sourceDirectory, "__statsconnect-skins.virtual.css");
const resolvedSeasonArtId = "\0virtual:statsconnect-season-art";

export type StatsConnectThemeOptions = Readonly<{
  /** Season to render. Defaults to `seasons/current.ts`. Its art must live in `src/seasons/<id>/`. */
  season?: Season;
  /**
   * Scope production emission to the slots and wordmark fonts this app actually uses.
   * Omit to emit every game's slots and wordmark fonts (also used in dev mode for `/dev/ui`).
   */
  app?: GameId;
}>;

type SlotTransform = Readonly<{
  widths: readonly number[];
  avif?: boolean;
  webpQuality?: number;
  avifQuality?: number;
}>;

const slotTransforms: Record<ArtSlot, SlotTransform> = {
  "hero-wide": { widths: [960, 1440], avif: true, webpQuality: 80, avifQuality: 60 },
  "hero-mobile": { widths: [640, 824], avif: true, webpQuality: 80, avifQuality: 60 },
  hero: { widths: [800, 1280], avif: true, webpQuality: 80, avifQuality: 60 },
  "hero-subject": { widths: [480, 720], avif: false, webpQuality: 82 },
  scene: { widths: [720], avif: false, webpQuality: 80 },
  "scene-wide": { widths: [1280], avif: false, webpQuality: 80 },
  bust: { widths: [128], avif: false, webpQuality: 82 },
};

type OptimizedArtEntry = Readonly<{
  defaultFile: string;
  webpVariants: readonly { width: number; file: string }[];
  avifVariants: readonly { width: number; file: string }[];
}>;

type OptimizedAssets = Readonly<{
  art: Map<string, OptimizedArtEntry>;
  brand: Map<string, string>;
  fonts: Map<string, string>;
}>;

function sourceFile(relative: string): string {
  return path.join(sourceDirectory, relative);
}

/** Which wordmark fonts and art slots an app references in production builds. */
export function scopedThemeTargets(season: Season, app?: GameId): {
  includeFonts?: readonly GameId[];
  includeArt?: Readonly<Partial<Record<GameId, readonly ArtSlot[]>>>;
} {
  if (!app) return {};
  if (app === "hub") {
    const includeArt: Partial<Record<GameId, readonly ArtSlot[]>> = {
      hub: season.games.hub.art,
    };
    for (const game of gameSites) {
      includeArt[game.id] = season.games[game.id].art.filter((slot) => slot === "scene");
    }
    return { includeFonts: [], includeArt };
  }
  return {
    includeFonts: [app],
    includeArt: { [app]: season.games[app].art },
  };
}

/** Every file the generated modules reference, as absolute paths. */
export function referencedFiles(season: Season = currentSeason, app?: GameId): string[] {
  const scope = scopedThemeTargets(season, app);
  const files = new Set<string>([sourceFile(brandPath("portal-frame.webp"))]);
  for (const game of games) {
    const skin = skins[game.id];
    files.add(sourceFile(brandPath(skin.icon)));
    if (skin.wordmarkFile && (!scope.includeFonts || scope.includeFonts.includes(game.id))) {
      files.add(sourceFile(brandPath(`fonts/${skin.wordmarkFile}`)));
    }
    const allowedArt = scope.includeArt ? (scope.includeArt[game.id] ?? []) : season.games[game.id].art;
    for (const slot of season.games[game.id].art) {
      if (allowedArt.includes(slot)) files.add(sourceFile(artPath(season.id, game.id, slot)));
    }
  }
  return [...files];
}

function resolveCacheDir(): string {
  const preferred = path.join(packageRoot, "node_modules", ".cache", "statsconnect-site-theme-v1");
  try {
    mkdirSync(preferred, { recursive: true });
    return preferred;
  } catch {
    const fallback = path.join(os.tmpdir(), "statsconnect-site-theme-v1");
    mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}

function hashKey(source: Buffer, spec: string): string {
  return createHash("sha256").update(spec).update(source).digest("hex").slice(0, 12);
}

async function ensureCachedFile(
  cacheDir: string,
  baseName: string,
  ext: string,
  key: string,
  producer: () => Promise<Uint8Array>,
): Promise<string> {
  const target = path.join(cacheDir, `${baseName}-${key}.${ext}`);
  if (!existsSync(target)) {
    const data = await producer();
    writeFileSync(target, data);
  }
  return target;
}

const requireFromPackage = createRequire(import.meta.url);

async function optimizeAssetsForBuild(season: Season, app?: GameId): Promise<OptimizedAssets> {
  const sharp = requireFromPackage("sharp") as typeof sharpType;
  const wawoff2 = requireFromPackage("wawoff2") as { compress(input: Uint8Array): Promise<Uint8Array> };
  const cacheDir = resolveCacheDir();
  const scope = scopedThemeTargets(season, app);
  const art = new Map<string, OptimizedArtEntry>();
  const brand = new Map<string, string>();
  const fonts = new Map<string, string>();
  const tasks: Promise<void>[] = [];

  // Portal frame: 512x512 source -> 128w WebP (rendered 24-48px)
  tasks.push((async () => {
    const src = readFileSync(sourceFile(brandPath("portal-frame.webp")));
    const key = hashKey(src, "portal-frame:128:webp:82");
    const file = await ensureCachedFile(cacheDir, "portal-frame", "webp", key, () =>
      sharp(src).resize({ width: 128, withoutEnlargement: true }).webp({ quality: 82, effort: 4 }).toBuffer(),
    );
    brand.set("portal-frame.webp", file);
  })());

  // Game icons: 180x180 PNG -> 64w WebP (rendered 16-28px; <=4kB so Vite can inline)
  for (const game of games) {
    const iconFile = skins[game.id].icon;
    if (iconFile === "portal-frame.webp") continue;
    tasks.push((async () => {
      const src = readFileSync(sourceFile(brandPath(iconFile)));
      const key = hashKey(src, `${iconFile}:64:webp:82`);
      const safeName = `${game.id}-icon`;
      const file = await ensureCachedFile(cacheDir, safeName, "webp", key, () =>
        sharp(src).resize({ width: 64, withoutEnlargement: true }).webp({ quality: 82, effort: 4 }).toBuffer(),
      );
      brand.set(iconFile, file);
    })());
  }

  // Wordmark fonts: TTF/OTF -> WOFF2
  for (const game of games) {
    const wordmarkFile = skins[game.id].wordmarkFile;
    if (!wordmarkFile) continue;
    if (scope.includeFonts && !scope.includeFonts.includes(game.id)) continue;
    tasks.push((async () => {
      const src = readFileSync(sourceFile(brandPath(`fonts/${wordmarkFile}`)));
      const key = hashKey(src, `woff2:${wordmarkFile}`);
      const stem = path.basename(wordmarkFile, path.extname(wordmarkFile));
      const file = await ensureCachedFile(cacheDir, stem, "woff2", key, () => wawoff2.compress(src));
      fonts.set(wordmarkFile, file);
    })());
  }

  // Scoped season art slots: responsive WebP + optional AVIF
  for (const game of games) {
    const allowedArt = scope.includeArt ? (scope.includeArt[game.id] ?? []) : season.games[game.id].art;
    for (const slot of season.games[game.id].art) {
      if (!allowedArt.includes(slot)) continue;
      tasks.push((async () => {
        const src = readFileSync(sourceFile(artPath(season.id, game.id, slot)));
        const spec = slotTransforms[slot];
        const baseName = `${game.id}-${slot}`;
        const webpVariants: { width: number; file: string }[] = [];
        const avifVariants: { width: number; file: string }[] = [];

        for (const width of spec.widths) {
          const webpKey = hashKey(src, `${game.id}:${slot}:${width}:webp:${spec.webpQuality ?? 80}`);
          const webpFile = await ensureCachedFile(cacheDir, `${baseName}-${width}w`, "webp", webpKey, () =>
            sharp(src)
              .resize({ width, withoutEnlargement: true })
              .webp({ quality: spec.webpQuality ?? 80, effort: 4 })
              .toBuffer(),
          );
          webpVariants.push({ width, file: webpFile });

          if (spec.avif) {
            const avifKey = hashKey(src, `${game.id}:${slot}:${width}:avif:${spec.avifQuality ?? 60}`);
            const avifFile = await ensureCachedFile(cacheDir, `${baseName}-${width}w`, "avif", avifKey, () =>
              sharp(src)
                .resize({ width, withoutEnlargement: true })
                .avif({ quality: spec.avifQuality ?? 60, effort: 2 })
                .toBuffer(),
            );
            avifVariants.push({ width, file: avifFile });
          }
        }

        art.set(`${game.id}:${slot}`, {
          defaultFile: webpVariants.at(-1)!.file,
          webpVariants,
          avifVariants,
        });
      })());
    }
  }

  await Promise.all(tasks);
  return { art, brand, fonts };
}

function relativeCssPath(targetFile: string): string {
  const relative = path.relative(sourceDirectory, targetFile).replaceAll(path.sep, "/");
  return relative.startsWith(".") ? relative : `./${relative}`;
}

function seasonArtModule(season: Season, app: GameId | undefined, optimized: OptimizedAssets | null): string {
  const scope = scopedThemeTargets(season, app);
  const imports: string[] = [];
  const importedByPath = new Map<string, string>();
  const reference = (absolutePath: string) => {
    const existing = importedByPath.get(absolutePath);
    if (existing) return existing;
    const name = `asset${imports.length}`;
    imports.push(`import ${name} from ${JSON.stringify(absolutePath)};`);
    importedByPath.set(absolutePath, name);
    return name;
  };

  const artEntries: string[] = [];
  const sourceEntries: string[] = [];

  for (const game of games) {
    const allowedArt = scope.includeArt ? (scope.includeArt[game.id] ?? []) : season.games[game.id].art;
    const slots: string[] = [];
    const sources: string[] = [];

    for (const slot of season.games[game.id].art) {
      if (!allowedArt.includes(slot)) continue;
      const entry = optimized?.art.get(`${game.id}:${slot}`);
      if (entry) {
        const defaultRef = reference(entry.defaultFile);
        slots.push(`${JSON.stringify(slot)}: ${defaultRef}`);
        const webpParts = entry.webpVariants.map((variant) => `\${${reference(variant.file)}} ${variant.width}w`);
        const avifParts = entry.avifVariants.map((variant) => `\${${reference(variant.file)}} ${variant.width}w`);
        const fields = [
          `src: ${defaultRef}`,
          ...(webpParts.length > 1 ? [`srcSet: \`${webpParts.join(", ")}\``] : []),
          ...(avifParts.length > 0 ? [`avifSrcSet: \`${avifParts.join(", ")}\``] : []),
        ];
        sources.push(`${JSON.stringify(slot)}: { ${fields.join(", ")} }`);
      } else {
        const ref = reference(sourceFile(artPath(season.id, game.id, slot)));
        slots.push(`${JSON.stringify(slot)}: ${ref}`);
        sources.push(`${JSON.stringify(slot)}: { src: ${ref} }`);
      }
    }
    artEntries.push(`  ${JSON.stringify(game.id)}: { ${slots.join(", ")} },`);
    sourceEntries.push(`  ${JSON.stringify(game.id)}: { ${sources.join(", ")} },`);
  }

  const icons = games.map((game) => {
    const iconFile = skins[game.id].icon;
    const file = optimized?.brand.get(iconFile) ?? sourceFile(brandPath(iconFile));
    return `  ${JSON.stringify(game.id)}: ${reference(file)},`;
  });
  const portalFrameFile = optimized?.brand.get("portal-frame.webp") ?? sourceFile(brandPath("portal-frame.webp"));
  const portalFrame = reference(portalFrameFile);

  return [
    ...imports,
    `export const seasonId = ${JSON.stringify(season.id)};`,
    `export const seasonArt = {\n${artEntries.join("\n")}\n};`,
    `export const seasonArtSources = {\n${sourceEntries.join("\n")}\n};`,
    `export const gameIcons = {\n${icons.join("\n")}\n};`,
    `export const portalFrame = ${portalFrame};`,
    "",
  ].join("\n");
}

/**
 * Vite plugin for the Network Shell theme. Provides `virtual:statsconnect-skins.css`
 * and `virtual:statsconnect-season-art`. Asset URLs go through Vite's asset pipeline,
 * so they are content-hashed in build, served in dev and prefixed with the app `base`.
 */
export function statsConnectTheme(options: StatsConnectThemeOptions = {}): Plugin {
  const season = options.season ?? currentSeason;
  let isBuild = false;
  let optimized: OptimizedAssets | null = null;

  return {
    name: "statsconnect-theme",
    enforce: "pre",
    configResolved(config) {
      isBuild = config.command === "build";
    },
    async buildStart() {
      const effectiveApp = isBuild ? options.app : undefined;
      const missing = referencedFiles(season, effectiveApp).filter((file) => !existsSync(file));
      if (missing.length) {
        this.error(`@statsconnect/site-theme: season ${season.id} is missing files:\n${missing.join("\n")}`);
      }
      optimized = isBuild ? await optimizeAssetsForBuild(season, effectiveApp) : null;
    },
    resolveId(id) {
      if (id === skinsCssModuleId) return resolvedSkinsCssId;
      if (id === seasonArtModuleId) return resolvedSeasonArtId;
      return null;
    },
    load(id) {
      const [file] = id.split("?", 1);
      const effectiveApp = isBuild ? options.app : undefined;
      if (file === resolvedSkinsCssId) {
        const scope = scopedThemeTargets(season, effectiveApp);
        if (!optimized) return generateSkinsCss({ season, ...scope });
        return generateSkinsCss({
          season,
          ...scope,
          artUrl: (seasonId, game, slot) => {
            const entry = optimized?.art.get(`${game}:${slot}`);
            return entry ? relativeCssPath(entry.defaultFile) : artPath(seasonId, game, slot);
          },
          brandUrl: (brandFile) => {
            const entry = optimized?.brand.get(brandFile);
            return entry ? relativeCssPath(entry) : brandPath(brandFile);
          },
          fontUrl: (_game, fontFile) => {
            const woff2 = optimized?.fonts.get(fontFile);
            if (woff2) return { url: relativeCssPath(woff2), format: "woff2" };
            return { url: brandPath(`fonts/${fontFile}`) };
          },
        });
      }
      if (file === resolvedSeasonArtId) return seasonArtModule(season, effectiveApp, optimized);
      return null;
    },
  };
}

export default statsConnectTheme;
