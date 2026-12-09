import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));
const ignoreScriptPath = path.join(repositoryRoot, "scripts/vercel-ignore.sh");

function runGit(cwd: string, ...args: string[]): string {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, `git ${args.join(" ")} failed: ${result.stderr}`);
  return result.stdout.trim();
}

function runIgnoreScript(cwd: string, env: Record<string, string | undefined> = {}): number | null {
  const cleanEnv: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
  };
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined) cleanEnv[key] = value;
  }
  const result = spawnSync("sh", [ignoreScriptPath], {
    cwd,
    env: cleanEnv,
    encoding: "utf8",
  });
  assert.equal(result.error, undefined);
  return result.status;
}

async function createFixtureRepo(): Promise<{
  appSha: string;
  docsSha: string;
  initialSha: string;
  mixedSha: string;
  repoDir: string;
}> {
  const repoDir = await mkdtemp(path.join(os.tmpdir(), "statsconnect-vercel-ignore-"));
  runGit(repoDir, "init", "-q");
  runGit(repoDir, "config", "user.email", "test@example.com");
  runGit(repoDir, "config", "user.name", "Test");

  await mkdir(path.join(repoDir, "apps/statsconnect"), { recursive: true });
  await mkdir(path.join(repoDir, "apps/ios/Views"), { recursive: true });
  await mkdir(path.join(repoDir, "docs/nested"), { recursive: true });
  await writeFile(path.join(repoDir, "apps/statsconnect/app.ts"), "export const v = 1;\n");
  await writeFile(path.join(repoDir, "apps/statsconnect/.env.example"), "VITE_EXAMPLE=1\n");
  await writeFile(path.join(repoDir, "README.md"), "# StatsConnect\n");
  runGit(repoDir, "add", ".");
  runGit(repoDir, "commit", "-qm", "initial");
  const initialSha = runGit(repoDir, "rev-parse", "HEAD");

  await writeFile(path.join(repoDir, "docs/notes.txt"), "top-level docs file\n");
  await writeFile(path.join(repoDir, "docs/nested/guide.md"), "nested doc\n");
  await writeFile(path.join(repoDir, "apps/ios/Info.plist"), "<plist/>\n");
  await writeFile(path.join(repoDir, "apps/ios/Views/Home.swift"), "struct Home {}\n");
  await writeFile(path.join(repoDir, "README.md"), "# StatsConnect v2\n");
  await writeFile(path.join(repoDir, "apps/statsconnect/NOTES.md"), "app markdown\n");
  runGit(repoDir, "add", ".");
  runGit(repoDir, "commit", "-qm", "ignored paths only");
  const docsSha = runGit(repoDir, "rev-parse", "HEAD");

  await writeFile(path.join(repoDir, "apps/statsconnect/app.ts"), "export const v = 2;\n");
  runGit(repoDir, "add", ".");
  runGit(repoDir, "commit", "-qm", "web app change");
  const appSha = runGit(repoDir, "rev-parse", "HEAD");

  await writeFile(path.join(repoDir, "README.md"), "# StatsConnect v3\n");
  await writeFile(path.join(repoDir, "apps/statsconnect/app.ts"), "export const v = 3;\n");
  runGit(repoDir, "add", ".");
  runGit(repoDir, "commit", "-qm", "mixed change");
  const mixedSha = runGit(repoDir, "rev-parse", "HEAD");

  return { appSha, docsSha, initialSha, mixedSha, repoDir };
}

test("vercel-ignore skips only when all changes between VERCEL_GIT_PREVIOUS_SHA and HEAD are ignored paths", async (context) => {
  const fixture = await createFixtureRepo();
  context.after(() => rm(fixture.repoDir, { force: true, recursive: true }));

  runGit(fixture.repoDir, "checkout", "-q", fixture.docsSha);
  // Only docs/**, apps/ios/**, and *.md changed -> exit 0 (skip build).
  assert.equal(runIgnoreScript(fixture.repoDir, { VERCEL_GIT_PREVIOUS_SHA: fixture.initialSha }), 0);

  // Removing .env.example from the working tree (as .vercelignore does) must not trigger a false diff.
  await unlink(path.join(fixture.repoDir, "apps/statsconnect/.env.example"));
  assert.equal(runIgnoreScript(fixture.repoDir, { VERCEL_GIT_PREVIOUS_SHA: fixture.initialSha }), 0);

  // FORCE_CONVEX_DEPLOY=1 always forces a build (exit 1).
  assert.equal(
    runIgnoreScript(fixture.repoDir, {
      FORCE_CONVEX_DEPLOY: "1",
      VERCEL_GIT_PREVIOUS_SHA: fixture.initialSha,
    }),
    1,
  );

  // Non-ignored app change -> exit 1 (build).
  runGit(fixture.repoDir, "checkout", "-qf", fixture.appSha);
  assert.equal(runIgnoreScript(fixture.repoDir, { VERCEL_GIT_PREVIOUS_SHA: fixture.docsSha }), 1);

  // Mixed ignored + non-ignored change -> exit 1 (build).
  runGit(fixture.repoDir, "checkout", "-qf", fixture.mixedSha);
  assert.equal(runIgnoreScript(fixture.repoDir, { VERCEL_GIT_PREVIOUS_SHA: fixture.appSha }), 1);
});

test("vercel-ignore builds (exit 1) on first branch deploy, manual redeploy, shallow clone, or invalid git state", async (context) => {
  const fixture = await createFixtureRepo();
  context.after(() => rm(fixture.repoDir, { force: true, recursive: true }));

  runGit(fixture.repoDir, "checkout", "-q", fixture.docsSha);

  // First deploy of a branch (unset or empty VERCEL_GIT_PREVIOUS_SHA) -> exit 1 even if HEAD only touched docs.
  assert.equal(runIgnoreScript(fixture.repoDir, {}), 1);
  assert.equal(runIgnoreScript(fixture.repoDir, { VERCEL_GIT_PREVIOUS_SHA: "" }), 1);

  // Manual redeploy of the same commit (VERCEL_GIT_PREVIOUS_SHA === HEAD) -> exit 1.
  assert.equal(runIgnoreScript(fixture.repoDir, { VERCEL_GIT_PREVIOUS_SHA: fixture.docsSha }), 1);

  // Unreachable SHA or flag-like value -> exit 1 (never 128 or other error exit codes).
  assert.equal(
    runIgnoreScript(fixture.repoDir, {
      VERCEL_GIT_PREVIOUS_SHA: "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
    }),
    1,
  );
  assert.equal(runIgnoreScript(fixture.repoDir, { VERCEL_GIT_PREVIOUS_SHA: "--all" }), 1);

  // Shallow clone (depth 1) missing VERCEL_GIT_PREVIOUS_SHA -> exit 1.
  runGit(fixture.repoDir, "branch", "docs-only", fixture.docsSha);
  const shallowParent = await mkdtemp(path.join(os.tmpdir(), "statsconnect-shallow-"));
  context.after(() => rm(shallowParent, { force: true, recursive: true }));

  const depth1Dir = path.join(shallowParent, "depth1");
  runGit(shallowParent, "clone", "-q", "--depth", "1", "--branch", "docs-only", `file://${fixture.repoDir}`, depth1Dir);
  assert.equal(runGit(depth1Dir, "rev-parse", "HEAD"), fixture.docsSha);
  assert.equal(runIgnoreScript(depth1Dir, { VERCEL_GIT_PREVIOUS_SHA: fixture.initialSha }), 1);

  // Shallow clone (depth 2) containing VERCEL_GIT_PREVIOUS_SHA with only ignored changes -> exit 0.
  const depth2Dir = path.join(shallowParent, "depth2");
  runGit(shallowParent, "clone", "-q", "--depth", "2", "--branch", "docs-only", `file://${fixture.repoDir}`, depth2Dir);
  assert.equal(runGit(depth2Dir, "rev-parse", "HEAD"), fixture.docsSha);
  assert.equal(runIgnoreScript(depth2Dir, { VERCEL_GIT_PREVIOUS_SHA: fixture.initialSha }), 0);

  // Non-git directory (missing .git) -> exit 1 (never 128).
  const noGitDir = await mkdtemp(path.join(os.tmpdir(), "statsconnect-nogit-"));
  context.after(() => rm(noGitDir, { force: true, recursive: true }));
  assert.equal(runIgnoreScript(noGitDir, { VERCEL_GIT_PREVIOUS_SHA: fixture.initialSha }), 1);
});
