import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

type LoadContext = { format?: string | null };
type LoadResult = { format: string; source?: string | ArrayBuffer | Uint8Array; shortCircuit?: boolean };
type NextLoad = (url: string, context: LoadContext) => Promise<LoadResult>;

let transform: typeof import("vite").transformWithOxc | undefined;

export async function load(url: string, context: LoadContext, nextLoad: NextLoad): Promise<LoadResult> {
  if (!url.startsWith("file:") || !url.endsWith(".tsx")) return nextLoad(url, context);
  transform ??= (await import("vite")).transformWithOxc;
  const filename = fileURLToPath(url);
  const source = await readFile(filename, "utf8");
  const result = await transform(source, filename, { lang: "tsx", jsx: { runtime: "automatic" } });
  return { format: "module", source: result.code, shortCircuit: true };
}
