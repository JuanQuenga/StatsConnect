import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { games } from "./games.ts";
import { currentSeason } from "./seasons/current.ts";
import type { Season } from "./seasons/types.ts";
import { artPath, brandPath, generateSkinsCss } from "./skins-css.ts";
import { skins } from "./skins/index.ts";

/** Stylesheet with one `[data-game]` block per game. Import it once per app. */
export const skinsCssModuleId = "virtual:statsconnect-skins.css";
/** JS module exporting the current season's Art Slot and brand URLs for `<img>`/`<picture>`. */
export const seasonArtModuleId = "virtual:statsconnect-season-art";

const sourceDirectory = fileURLToPath(new URL(".", import.meta.url));
// A path inside src/ (never written to disk) so Vite resolves the CSS's
// relative url()s against src/, hashing and emitting each file in build.
const resolvedSkinsCssId = path.join(sourceDirectory, "__statsconnect-skins.virtual.css");
const resolvedSeasonArtId = "\0virtual:statsconnect-season-art";

export type StatsConnectThemeOptions = Readonly<{
  /** Season to render. Defaults to `seasons/current.ts`. Its art must live in `src/seasons/<id>/`. */
  season?: Season;
}>;

function sourceFile(relative: string): string {
  return path.join(sourceDirectory, relative);
}

/** Every file the generated modules reference, as absolute paths. */
export function referencedFiles(season: Season = currentSeason): string[] {
  const files = new Set<string>([sourceFile(brandPath("portal-frame.webp"))]);
  for (const game of games) {
    const skin = skins[game.id];
    files.add(sourceFile(brandPath(skin.icon)));
    if (skin.wordmarkFile) files.add(sourceFile(brandPath(`fonts/${skin.wordmarkFile}`)));
    for (const slot of season.games[game.id].art) files.add(sourceFile(artPath(season.id, game.id, slot)));
  }
  return [...files];
}

function seasonArtModule(season: Season): string {
  const imports: string[] = [];
  const reference = (file: string) => {
    const name = `asset${imports.length}`;
    imports.push(`import ${name} from ${JSON.stringify(sourceFile(file))};`);
    return name;
  };
  const art = games.map((game) => {
    const slots = season.games[game.id].art.map(
      (slot) => `${JSON.stringify(slot)}: ${reference(artPath(season.id, game.id, slot))}`,
    );
    return `  ${JSON.stringify(game.id)}: { ${slots.join(", ")} },`;
  });
  const icons = games.map((game) => `  ${JSON.stringify(game.id)}: ${reference(brandPath(skins[game.id].icon))},`);
  const portalFrame = reference(brandPath("portal-frame.webp"));
  return [
    ...imports,
    `export const seasonId = ${JSON.stringify(season.id)};`,
    `export const seasonArt = {\n${art.join("\n")}\n};`,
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
  return {
    name: "statsconnect-theme",
    enforce: "pre",
    buildStart() {
      const missing = referencedFiles(season).filter((file) => !existsSync(file));
      if (missing.length) {
        this.error(`@statsconnect/site-theme: season ${season.id} is missing files:\n${missing.join("\n")}`);
      }
    },
    resolveId(id) {
      if (id === skinsCssModuleId) return resolvedSkinsCssId;
      if (id === seasonArtModuleId) return resolvedSeasonArtId;
      return null;
    },
    load(id) {
      const [file] = id.split("?", 1);
      if (file === resolvedSkinsCssId) return generateSkinsCss({ season });
      if (file === resolvedSeasonArtId) return seasonArtModule(season);
      return null;
    },
  };
}

export default statsConnectTheme;
