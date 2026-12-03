export const MAX_CRAWL_BATCH_SIZE = 25;
export const MAX_FAILURE_BACKOFF_MS = 24 * 60 * 60 * 1_000;

export type PipelineRunState = "running" | "succeeded" | "failed";

export type RunLifecycle = {
  state: PipelineRunState;
  startedAt: number;
  finishedAt?: number;
};

export type TargetLease = {
  runId?: string;
  token?: string;
  claimedAt?: number;
  expiresAt?: number;
};

export type CrawlTargetState = {
  nextDueAt: number;
  lastFetchedAt?: number;
  lastBattleTime?: string;
  consecutiveFailures: number;
  lease: TargetLease;
};

export type CrawlOutcome =
  | { type: "success"; lastBattleTime?: string }
  | { type: "failure" };

export type TargetSettlement =
  | { status: "stale_lease"; target: CrawlTargetState }
  | { status: "accepted"; target: CrawlTargetState; backoffMs?: number };

export type RetentionCategory =
  | "battles"
  | "fetchLogs"
  | "runs"
  | "snapshots"
  | "playerBattles"
  | "dailyBrawlerStats"
  | "dailyMatchups"
  | "clubSnapshots"
  | "clubMemberSnapshots"
  | "clubActivityEvents"
  | "playerCache"
  | "apiBudgets"
  | "apiTelemetry";

/**
 * Rows one retention transaction may delete, per category.
 *
 * A Convex transaction may read 16 MiB. The old job probed every category in
 * one transaction with the same row count, so 257 cached player payloads
 * (~110 KB each) blew the limit and rolled back every other category's
 * deletes with it. Each category now runs in its own transaction with a row
 * count sized to its documents: small rows delete by the thousand, large
 * payload rows a handful at a time.
 */
export const RETENTION_BATCH_ROWS: Record<RetentionCategory, number> = {
  battles: 1_000,
  fetchLogs: 1_000,
  runs: 500,
  // Legacy snapshots can carry a ~40 KB inline roster.
  snapshots: 100,
  playerBattles: 1_000,
  dailyBrawlerStats: 1_000,
  dailyMatchups: 1_000,
  clubSnapshots: 500,
  clubMemberSnapshots: 1_000,
  clubActivityEvents: 1_000,
  // Each row holds a full profile and battle-log payload (~110 KB).
  playerCache: 8,
  apiBudgets: 500,
  apiTelemetry: 500,
};

export const RETENTION_CATEGORIES = Object.keys(RETENTION_BATCH_ROWS) as RetentionCategory[];

/**
 * Upper bounds for one cron run. Steady state needs a few dozen transactions;
 * the bounds only matter while a backlog drains, where they keep the action
 * well inside its 10-minute limit (about 300,000 small rows per run).
 */
export const MAX_RETENTION_CALLS_PER_RUN = 300;
export const MAX_RETENTION_RUN_MS = 5 * 60 * 1_000;

function positiveInteger(value: number, maximum: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(Math.max(Math.floor(value), 1), maximum);
}

export function beginRun(now: number): RunLifecycle {
  return { state: "running", startedAt: now };
}

export function finishRun(
  run: RunLifecycle,
  outcome: Exclude<PipelineRunState, "running">,
  now: number,
): RunLifecycle {
  if (run.state !== "running") return run;
  return { ...run, state: outcome, finishedAt: now };
}

export function isRunActive(
  run: { state?: PipelineRunState; finishedAt?: number } | null,
): boolean {
  if (!run || run.finishedAt !== undefined) return false;
  return run.state === undefined || run.state === "running";
}

export function claimTarget(
  target: CrawlTargetState,
  claim: { runId: string; token: string; now: number; leaseMs: number },
): CrawlTargetState {
  const leaseMs = positiveInteger(claim.leaseMs, MAX_FAILURE_BACKOFF_MS);
  const expiresAt = claim.now + leaseMs;
  return {
    ...target,
    nextDueAt: expiresAt,
    lease: {
      runId: claim.runId,
      token: claim.token,
      claimedAt: claim.now,
      expiresAt,
    },
  };
}

export function retryBackoffMs(revisitMs: number, consecutiveFailures: number): number {
  const base = positiveInteger(revisitMs, MAX_FAILURE_BACKOFF_MS);
  const exponent = Math.min(Math.max(Math.floor(consecutiveFailures), 0), 6);
  return Math.min(base * 2 ** exponent, MAX_FAILURE_BACKOFF_MS);
}

export function settleTarget(
  target: CrawlTargetState,
  settlement: {
    runId: string;
    token: string;
    now: number;
    revisitMs: number;
    outcome: CrawlOutcome;
  },
): TargetSettlement {
  const lease = target.lease;
  const ownsCurrentLease =
    lease.runId === settlement.runId &&
    lease.token === settlement.token &&
    lease.expiresAt !== undefined &&
    lease.expiresAt >= settlement.now;

  if (!ownsCurrentLease) return { status: "stale_lease", target };

  if (settlement.outcome.type === "success") {
    return {
      status: "accepted",
      target: {
        ...target,
        nextDueAt: settlement.now + positiveInteger(settlement.revisitMs, MAX_FAILURE_BACKOFF_MS),
        lastFetchedAt: settlement.now,
        lastBattleTime: settlement.outcome.lastBattleTime ?? target.lastBattleTime,
        consecutiveFailures: 0,
        lease: {},
      },
    };
  }

  const failures = target.consecutiveFailures + 1;
  const backoffMs = retryBackoffMs(settlement.revisitMs, failures);
  return {
    status: "accepted",
    backoffMs,
    target: {
      ...target,
      nextDueAt: settlement.now + backoffMs,
      consecutiveFailures: failures,
      lease: {},
    },
  };
}

export function retentionCutoffs(now: number): {
  battleCutoff: number;
  telemetryCutoff: number;
  snapshotCutoff: number;
  playerBattleCutoff: number;
  dailyStatsCutoff: number;
  clubHistoryCutoff: number;
} {
  const dayMs = 24 * 60 * 60 * 1_000;
  return {
    battleCutoff: now - 30 * dayMs,
    telemetryCutoff: now - 7 * dayMs,
    snapshotCutoff: now - 365 * dayMs,
    // Per-player battle history keeps a year; aggregates and club history age
    // out faster because their value decays once rollups absorb them.
    playerBattleCutoff: now - 365 * dayMs,
    dailyStatsCutoff: now - 90 * dayMs,
    clubHistoryCutoff: now - 90 * dayMs,
  };
}

/**
 * Order of retention transactions for one cron run: round-robin over the
 * categories that still report expired rows, so a large backlog in one table
 * never starves the others, bounded by the per-run call budget.
 */
export async function drainRetention(
  deleteBatch: (category: RetentionCategory) => Promise<{ deleted: number; more: boolean }>,
  options: { maxCalls?: number; maxRunMs?: number; clock?: () => number } = {},
): Promise<{ deleted: number; calls: number; drained: boolean }> {
  const maxCalls = options.maxCalls ?? MAX_RETENTION_CALLS_PER_RUN;
  const clock = options.clock ?? Date.now;
  const deadline = clock() + (options.maxRunMs ?? MAX_RETENTION_RUN_MS);
  const exhausted = () => calls >= maxCalls || clock() >= deadline;
  let pending = [...RETENTION_CATEGORIES];
  let deleted = 0;
  let calls = 0;
  while (pending.length > 0 && !exhausted()) {
    const next: RetentionCategory[] = [];
    for (const category of pending) {
      if (exhausted()) {
        next.push(category);
        continue;
      }
      const result = await deleteBatch(category);
      calls += 1;
      deleted += result.deleted;
      if (result.more) next.push(category);
    }
    pending = next;
  }
  return { deleted, calls, drained: pending.length === 0 };
}
