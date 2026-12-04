import type * as PipelinePolicy from "./pipelinePolicy";

const {
  beginRun,
  claimTarget,
  finishRun,
  drainRetention,
  RETENTION_BATCH_ROWS,
  RETENTION_CATEGORIES,
  retryBackoffMs,
  settleTarget,
} = (await import(new URL("./pipelinePolicy.ts", import.meta.url).href)) as typeof PipelinePolicy;

type CrawlTargetState = PipelinePolicy.CrawlTargetState;

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function equal<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, received ${String(actual)}`);
  }
}

function scenario(name: string, run: () => void): void {
  run();
  console.log(`ok - ${name}`);
}

function successfulCrawlScenario(): void {
  const startedAt = 1_000;
  const run = beginRun(startedAt);
  const target: CrawlTargetState = {
    nextDueAt: startedAt,
    consecutiveFailures: 2,
    lease: {},
  };
  const claimed = claimTarget(target, {
    runId: "run-success",
    token: "lease-success",
    now: startedAt,
    leaseMs: 300,
  });
  const settled = settleTarget(claimed, {
    runId: "run-success",
    token: "lease-success",
    now: 1_200,
    revisitMs: 1_000,
    outcome: { type: "success", lastBattleTime: "20260816T120000.000Z" },
  });

  equal(settled.status, "accepted", "the current worker completes its target");
  if (settled.status !== "accepted") return;
  equal(settled.target.consecutiveFailures, 0, "success resets target failures");
  equal(settled.target.nextDueAt, 2_200, "success schedules the normal revisit");
  equal(
    settled.target.lastBattleTime,
    "20260816T120000.000Z",
    "success advances the battle cursor",
  );
  equal(settled.target.lease.token, undefined, "completion releases the lease");

  const finished = finishRun(run, "succeeded", 1_250);
  equal(finished.state, "succeeded", "the run reaches the succeeded state");
  equal(finished.finishedAt, 1_250, "the run records its finish time");
}

function retryBackoffScenario(): void {
  const target = claimTarget(
    { nextDueAt: 0, consecutiveFailures: 1, lease: {} },
    { runId: "run-retry", token: "lease-retry", now: 10_000, leaseMs: 500 },
  );
  const settled = settleTarget(target, {
    runId: "run-retry",
    token: "lease-retry",
    now: 10_200,
    revisitMs: 1_000,
    outcome: { type: "failure" },
  });

  equal(settled.status, "accepted", "the lease owner can report a failure");
  if (settled.status !== "accepted") return;
  equal(settled.target.consecutiveFailures, 2, "failure count advances exactly once");
  equal(settled.backoffMs, 4_000, "retry uses exponential backoff");
  equal(settled.target.nextDueAt, 14_200, "failure schedules retry from completion time");
  equal(
    retryBackoffMs(60 * 60 * 1_000, 99),
    24 * 60 * 60 * 1_000,
    "retry backoff is capped at one day",
  );
}

function staleLeaseScenario(): void {
  const target = claimTarget(
    { nextDueAt: 0, consecutiveFailures: 0, lease: {} },
    { runId: "run-old", token: "lease-old", now: 5_000, leaseMs: 100 },
  );
  const expired = settleTarget(target, {
    runId: "run-old",
    token: "lease-old",
    now: 5_101,
    revisitMs: 1_000,
    outcome: { type: "success" },
  });
  equal(expired.status, "stale_lease", "an expired lease cannot complete");
  assert(expired.target === target, "stale completion leaves the target unchanged");

  const reclaimed = claimTarget(target, {
    runId: "run-new",
    token: "lease-new",
    now: 5_101,
    leaseMs: 100,
  });
  const superseded = settleTarget(reclaimed, {
    runId: "run-old",
    token: "lease-old",
    now: 5_150,
    revisitMs: 1_000,
    outcome: { type: "failure" },
  });
  equal(superseded.status, "stale_lease", "a superseded owner cannot mutate a newer lease");
  equal(superseded.target.lease.token, "lease-new", "the newer lease remains intact");
}

function runFailureScenario(): void {
  const running = beginRun(20_000);
  const failed = finishRun(running, "failed", 20_500);
  const duplicate = finishRun(failed, "succeeded", 20_600);

  equal(failed.state, "failed", "failure makes the run terminal");
  equal(failed.finishedAt, 20_500, "failure records its finish time");
  assert(duplicate === failed, "second completion does not change a terminal run");
}

async function retentionBatchScenario(): Promise<void> {
  // Large payload rows must never share the row budget of small rows: 257
  // cached player payloads in one transaction is what broke retention.
  assert(RETENTION_BATCH_ROWS.playerCache * 150_000 < 4 * 1024 * 1024, "payload rows stay far below the read limit");
  assert(RETENTION_BATCH_ROWS.snapshots * 60_000 < 8 * 1024 * 1024, "legacy snapshots stay below the read limit");

  const backlog = new Map<string, number>([
    ["battles", 2_500],
    ["playerCache", 20],
    ["runs", 1],
  ]);
  const order: string[] = [];
  const result = await drainRetention(async (category) => {
    order.push(category);
    const remaining = backlog.get(category) ?? 0;
    const deleted = Math.min(remaining, RETENTION_BATCH_ROWS[category]);
    backlog.set(category, remaining - deleted);
    return { deleted, more: deleted === RETENTION_BATCH_ROWS[category] };
  });
  equal(result.deleted, 2_521, "every expired row in every category is deleted");
  equal(result.drained, true, "a drained backlog stops the run");
  equal(order.slice(0, RETENTION_CATEGORIES.length).join(), RETENTION_CATEGORIES.join(), "the first pass visits every category once");
  equal(order.filter((category) => category === "battles").length, 3, "a backlog keeps only its own category running");
  equal(order.filter((category) => category === "runs").length, 1, "an empty category is visited once per run");

  const failing = await drainRetention(
    async (category) => ({ deleted: RETENTION_BATCH_ROWS[category], more: true }),
    { maxCalls: 30 },
  );
  equal(failing.calls, 30, "the per-run call budget bounds an endless backlog");
  equal(failing.drained, false, "an unfinished backlog is reported");

  let now = 0;
  const timed = await drainRetention(
    async () => {
      now += 1_000;
      return { deleted: 1, more: true };
    },
    { maxRunMs: 5_000, clock: () => now },
  );
  equal(timed.calls, 5, "the time budget bounds a slow run");
}

console.log("TAP version 13");
scenario("successful crawl", successfulCrawlScenario);
scenario("retry and backoff", retryBackoffScenario);
scenario("expired and stale lease completion", staleLeaseScenario);
scenario("run failure", runFailureScenario);
await retentionBatchScenario();
console.log("ok - retention batching");
