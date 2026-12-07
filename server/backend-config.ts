import { readFile } from "node:fs/promises";
import path from "node:path";
import { profilePreviewConfigPath, profilePreviewConfiguration, type ProfilePreviewConfiguration } from "../shared/profile-preview-config.ts";

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid backend configuration");
  return value as Record<string, unknown>;
}

function string(value: unknown): string {
  if (typeof value !== "string") throw new Error("Invalid backend configuration");
  return value;
}

export async function configuredBackend(): Promise<ProfilePreviewConfiguration> {
  const environment = profilePreviewConfiguration(process.env);
  if (environment) return environment;
  try {
    const source = record(JSON.parse(await readFile(path.join(process.cwd(), profilePreviewConfigPath), "utf8")));
    const built = profilePreviewConfiguration({ CONVEX_URL: string(source.convexUrl), CONVEX_SITE_URL: string(source.convexSiteUrl) });
    if (built) return built;
  } catch { /* Missing build configuration gets the same honest fallback as missing runtime configuration. */ }
  throw new Error("Profile preview backend is not configured");
}
