import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const config = JSON.parse(await readFile("dist/profile-preview-config.json", "utf8"));
if (!config?.convexUrl || !config?.convexSiteUrl) throw Error("Set VITE_CONVEX_URL before building the site");
const shell = await readFile("dist/pages/hub/index.html", "utf8");
await mkdir("cloudflare/generated", { recursive: true });
await writeFile("cloudflare/generated/site.json", JSON.stringify({ shell, config, version: createHash("sha256").update(shell).digest("hex").slice(0, 16) }));
await writeFile("dist/.assetsignore", "**/.vite/**\n**/*.map\nprofile-preview-config.json\n");
