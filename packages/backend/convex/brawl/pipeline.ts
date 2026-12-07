import { v, type Infer } from "convex/values";
import { internalMutation, query, type MutationCtx } from "../_generated/server";
import type { Doc, Id, TableNames } from "../_generated/dataModel";
import {
  claimTarget,
  isRunActive,
  MAX_CRAWL_BATCH_SIZE,
  RETENTION_BATCH_ROWS,
  retentionCutoffs,
  type RetentionCategory,
  settleTarget,
} from "./pipelinePolicy";
import {
  adaptivePollDelayMs,
  boundedInteger,
  envEnabled,
  hourBucket,
  telemetryBucket,
} from "./controls";
import {
  apiBudgetScope,
  crawlSource,
  pipelineRunState,
  upstreamConsumer,
  upstreamErrorCode,
  upstreamOutcome,
  upstreamSource,
} from "./schema";

declare const process: { env: Record<string, string | undefined> };

const targetInput = v.object({
  tag: v.string(),
  source: crawlSource,
  priority: v.number(),
});

const leasedTarget = v.object({
  id: v.id("brawlCrawlTargets"),
  tag: v.string(),
  lastBattleTime: v.optional(v.string()),
  lastProfileFetchedAt: v.optional(v.number()),
  leaseToken: v.string(),
  leaseExpiresAt: v.number(),
});

const crawlOutcome = v.union(
  v.object({
    type: v.literal("success"),
    lastBattleTime: v.optional(v.string()),
    battles: v.number(),
    profileSnapshotCreated: v.boolean(),
    profileFetched: v.optional(v.boolean()),
  }),
  v.object({
    type: v.literal("failure"),
    note: v.optional(v.string()),
  }),
);

const telemetryEventFields = {
  operation: v.string(),
  consumer: upstreamConsumer,
  outcome: upstreamOutcome,
  status: v.optional(v.number()),
  fetchedAt: v.optional(v.number()),
  runId: v.optional(v.id("brawlPipelineRuns")),
  source: v.optional(upstreamSource),
  durationMs: v.optional(v.number()),
  errorCode: v.optional(upstreamErrorCode),
};
const telemetryEventObject = v.object(telemetryEventFields);

async function applyTelemetryBuckets(
  ctx: MutationCtx,
  events: Array<Infer<typeof telemetryEventObject>>,
  now: number,
): Promise<void> {
  if (events.length === 0) return;
  const buckets = new Map<
    string,
    {
      key: string;
      scope: "crawl" | "public";
      endpoint: string;
      bucketStartedAt: number;
      calls: number;
      failures: number;
      rateLimited: number;
      serverErrors: number;
    }
  >();

  for (const event of events) {
    const bucketStartedAt = telemetryBucket(event.fetchedAt ?? now);
    const scope = event.consumer === "crawler" ? "crawl" : "public";
    const key = `${scope}:${event.operation}:${bucketStartedAt}`;
    const bucket = buckets.get(key) ?? {
      key,
      scope,
      endpoint: event.operation,
      bucketStartedAt,
      calls: 0,
      failures: 0,
      rateLimited: 0,
      serverErrors: 0,
    };
    bucket.calls += 1;
    if (event.outcome !== "success") bucket.failures += 1;
    if (event.status === 429 || event.errorCode === "rate_limited") bucket.rateLimited += 1;
    if ((event.status ?? 0) >= 500) bucket.serverErrors += 1;
    buckets.set(key, bucket);
  }

  const aggregated = [...buckets.values()];
  const existingRows = await Promise.all(
    aggregated.map((entry) =>
      ctx.db.query("brawlApiTelemetryBuckets").withIndex("by_key", (q) => q.eq("key", entry.key)).unique(),
    ),
  );
  await Promise.all(
    aggregated.map((entry, idx) => {
      const existing = existingRows[idx];
      if (existing) {
        return ctx.db.patch(existing._id, {
          calls: existing.calls + entry.calls,
          failures: existing.failures + entry.failures,
          rateLimited: existing.rateLimited + entry.rateLimited,
          serverErrors: existing.serverErrors + entry.serverErrors,
          updatedAt: now,
        });
      }
      return ctx.db.insert("brawlApiTelemetryBuckets", { ...entry, updatedAt: now });
    }),
  );
}

const targetOutcomeResult = v.union(
  v.object({
    status: v.literal("accepted"),
    nextDueAt: v.number(),
    consecutiveFailures: v.number(),
    backoffMs: v.optional(v.number()),
  }),
  v.object({ status: v.literal("stale_lease") }),
  v.object({ status: v.literal("run_inactive") }),
);

async function incrementCounter(
  ctx: MutationCtx,
  name: string,
  amount: number,
  now: number,
): Promise<void> {
  if (amount === 0) return;
  const existing = await ctx.db
    .query("brawlPipelineCounters")
    .withIndex("by_name", (q) => q.eq("name", name))
    .unique();
  if (existing) {
    await ctx.db.patch(existing._id, {
      value: existing.value + amount,
      updatedAt: now,
    });
    return;
  }
  await ctx.db.insert("brawlPipelineCounters", { name, value: amount, updatedAt: now });
}

export const reserveApiBudget = internalMutation({
  args: {
    scope: apiBudgetScope,
    requested: v.number(),
    limit: v.number(),
    now: v.number(),
  },
  returns: v.object({ granted: v.number(), used: v.number(), limit: v.number() }),
  handler: async (ctx, args) => {
    const requested = Math.max(0, Math.floor(args.requested));
    const limit = Math.max(0, Math.floor(args.limit));
    const bucketStartedAt = hourBucket(args.now);
    const key = `${args.scope}:${bucketStartedAt}`;
    const row = await ctx.db
      .query("brawlApiBudgets")
      .withIndex("by_key", (query) => query.eq("key", key))
      .unique();
    const used = row?.reserved ?? 0;
    const granted = Math.min(requested, Math.max(0, limit - used));

    if (row) {
      if (granted > 0) {
        await ctx.db.patch(row._id, {
          reserved: used + granted,
          updatedAt: args.now,
        });
      }
    } else if (granted > 0) {
      await ctx.db.insert("brawlApiBudgets", {
        key,
        scope: args.scope,
        bucketStartedAt,
        reserved: granted,
        updatedAt: args.now,
      });
    }

    return { granted, used: used + granted, limit };
  },
});

export const releaseApiBudget = internalMutation({
  args: { scope: apiBudgetScope, unused: v.number(), now: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const unused = Math.max(0, Math.floor(args.unused));
    if (unused === 0) return null;
    const bucketStartedAt = hourBucket(args.now);
    const key = `${args.scope}:${bucketStartedAt}`;
    const row = await ctx.db
      .query("brawlApiBudgets")
      .withIndex("by_key", (query) => query.eq("key", key))
      .unique();
    if (row) {
      await ctx.db.patch(row._id, {
        reserved: Math.max(0, row.reserved - unused),
        updatedAt: args.now,
      });
    }
    return null;
  },
});

export const recordUpstreamFetch = internalMutation({
  args: telemetryEventFields,
  returns: v.null(),
  handler: async (ctx, args) => {
    await applyTelemetryBuckets(ctx, [args], Date.now());
    return null;
  },
});

export const recordTelemetryBatch = internalMutation({
  args: { events: v.array(telemetryEventObject) },
  returns: v.null(),
  handler: async (ctx, args) => {
    await applyTelemetryBuckets(ctx, args.events, Date.now());
    return null;
  },
});

export const beginPipelineRun = internalMutation({
  args: { job: v.string() },
  returns: v.id("brawlPipelineRuns"),
  handler: async (ctx, args) => {
    const now = Date.now();
    return await ctx.db.insert("brawlPipelineRuns", {
      job: args.job,
      startedAt: now,
      ok: false,
      state: "running",
      updatedAt: now,
      claimed: 0,
      staleCompletions: 0,
      discovered: 0,
      fetched: 0,
      battles: 0,
      failures: 0,
    });
  },
});

export const recordDiscoveryResult = internalMutation({
  args: {
    runId: v.id("brawlPipelineRuns"),
    targets: v.array(targetInput),
    directorySightings: v.number(),
    failures: v.number(),
  },
  returns: v.union(
    v.object({ status: v.literal("recorded"), discovered: v.number(), added: v.number() }),
    v.object({ status: v.literal("already_recorded"), discovered: v.number(), added: v.number() }),
    v.object({ status: v.literal("run_inactive"), discovered: v.number(), added: v.number() }),
  ),
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!isRunActive(run) || run?.job !== "discover") {
      return { status: "run_inactive" as const, discovered: 0, added: 0 };
    }
    if (run.discoveryRecordedAt !== undefined) {
      return {
        status: "already_recorded" as const,
        discovered: run.discovered ?? 0,
        added: run.added ?? 0,
      };
    }

    const now = Date.now();
    const byTag = new Map<string, (typeof args.targets)[number]>();
    for (const target of args.targets) {
      const existing = byTag.get(target.tag);
      if (!existing || target.priority < existing.priority) byTag.set(target.tag, target);
    }
    const targets = [...byTag.values()].slice(0, 500);
    let added = 0;
    for (const target of targets) {
      const existing = await ctx.db
        .query("brawlCrawlTargets")
        .withIndex("by_tag", (q) => q.eq("tag", target.tag))
        .unique();
      if (existing) {
        if (target.priority < existing.priority || existing.disabled) {
          await ctx.db.patch(existing._id, {
            disabled: false,
            priority: Math.min(existing.priority, target.priority),
            source: target.priority < existing.priority ? target.source : existing.source,
          });
        }
        continue;
      }
      await ctx.db.insert("brawlCrawlTargets", {
        ...target,
        nextDueAt: now,
        consecutiveFailures: 0,
        disabled: false,
      });
      added += 1;
    }
    const discovered = byTag.size;
    const directorySightings = Math.max(Math.floor(args.directorySightings), 0);
    const failures = Math.max(Math.floor(args.failures), 0);
    await ctx.db.patch(args.runId, {
      discovered,
      added,
      directorySightings,
      failures,
      discoveryRecordedAt: now,
      updatedAt: now,
    });
    await incrementCounter(ctx, "targets_discovered", discovered, now);
    await incrementCounter(ctx, "targets_added", added, now);
    await incrementCounter(ctx, "directory_sightings", directorySightings, now);
    await incrementCounter(ctx, "api_failures", failures, now);
    return { status: "recorded" as const, discovered, added };
  },
});

export const claimCrawlBatch = internalMutation({
  args: {
    runId: v.id("brawlPipelineRuns"),
    limit: v.number(),
    leaseMs: v.number(),
  },
  returns: v.union(
    v.object({ status: v.literal("claimed"), targets: v.array(leasedTarget) }),
    v.object({ status: v.literal("run_inactive"), targets: v.array(leasedTarget) }),
  ),
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!isRunActive(run)) return { status: "run_inactive" as const, targets: [] };

    const now = Date.now();
    const limit = Math.min(Math.max(Math.floor(args.limit), 1), MAX_CRAWL_BATCH_SIZE);
    const rows = await ctx.db
      .query("brawlCrawlTargets")
      .withIndex("by_due", (q) => q.eq("disabled", false).lte("nextDueAt", now))
      .take(limit);
    const targets = [];

    for (const row of rows) {
      const leaseToken = `${args.runId}:${row._id}:${now}`;
      const claimed = claimTarget(
        {
          nextDueAt: row.nextDueAt,
          lastFetchedAt: row.lastFetchedAt,
          lastBattleTime: row.lastBattleTime,
          consecutiveFailures: row.consecutiveFailures,
          lease: {},
        },
        { runId: args.runId, token: leaseToken, now, leaseMs: args.leaseMs },
      );
      const leaseExpiresAt = claimed.lease.expiresAt;
      if (leaseExpiresAt === undefined) throw new Error("Claim policy did not create a lease");
      await ctx.db.patch(row._id, {
        nextDueAt: claimed.nextDueAt,
        leaseRunId: args.runId,
        leaseToken,
        leaseClaimedAt: now,
        leaseExpiresAt,
      });
      targets.push({
        id: row._id,
        tag: row.tag,
        lastBattleTime: row.lastBattleTime,
        lastProfileFetchedAt: row.lastProfileFetchedAt,
        leaseToken,
        leaseExpiresAt,
      });
    }

    await ctx.db.patch(args.runId, {
      claimed: (run?.claimed ?? 0) + targets.length,
      updatedAt: now,
    });
    await incrementCounter(ctx, "targets_claimed", targets.length, now);
    return { status: "claimed" as const, targets };
  },
});

async function applyTargetSettlement(
  ctx: MutationCtx,
  params: {
    runId: Id<"brawlPipelineRuns">;
    target: Doc<"brawlCrawlTargets">;
    leaseToken: string;
    revisitMs: number;
    outcome: Infer<typeof crawlOutcome>;
    now: number;
  },
) {
  const { runId, target, leaseToken, revisitMs, outcome, now } = params;
  const settlement = settleTarget(
    {
      nextDueAt: target.nextDueAt,
      lastFetchedAt: target.lastFetchedAt,
      lastBattleTime: target.lastBattleTime,
      consecutiveFailures: target.consecutiveFailures,
      lease: {
        runId: target.leaseRunId,
        token: target.leaseToken,
        claimedAt: target.leaseClaimedAt,
        expiresAt: target.leaseExpiresAt,
      },
    },
    {
      runId,
      token: leaseToken,
      now,
      revisitMs,
      outcome,
    },
  );

  if (settlement.status === "stale_lease") {
    return { status: "stale_lease" as const };
  }

  const emptyPolls =
    outcome.type === "success"
      ? outcome.battles === 0
        ? (target.consecutiveEmptyPolls ?? 0) + 1
        : 0
      : (target.consecutiveEmptyPolls ?? 0);
  const nextDueAt =
    outcome.type === "success"
      ? now + adaptivePollDelayMs(revisitMs, emptyPolls, target.priority)
      : settlement.target.nextDueAt;

  await ctx.db.patch(target._id, {
    nextDueAt,
    lastFetchedAt: settlement.target.lastFetchedAt,
    lastBattleTime: settlement.target.lastBattleTime,
    consecutiveFailures: settlement.target.consecutiveFailures,
    consecutiveEmptyPolls: emptyPolls,
    ...(outcome.type === "success" && outcome.profileFetched
      ? { lastProfileFetchedAt: now }
      : {}),
    leaseRunId: undefined,
    leaseToken: undefined,
    leaseClaimedAt: undefined,
    leaseExpiresAt: undefined,
  });

  return {
    status: "accepted" as const,
    nextDueAt,
    consecutiveFailures: settlement.target.consecutiveFailures,
    backoffMs: settlement.backoffMs,
  };
}

export const recordCrawlOutcome = internalMutation({
  args: {
    runId: v.id("brawlPipelineRuns"),
    targetId: v.id("brawlCrawlTargets"),
    leaseToken: v.string(),
    revisitMs: v.number(),
    outcome: crawlOutcome,
  },
  returns: targetOutcomeResult,
  handler: async (ctx, args) => {
    const [run, target] = await Promise.all([ctx.db.get(args.runId), ctx.db.get(args.targetId)]);
    if (!isRunActive(run)) return { status: "run_inactive" as const };
    if (!target) return { status: "stale_lease" as const };

    const now = Date.now();
    const settled = await applyTargetSettlement(ctx, {
      runId: args.runId,
      target,
      leaseToken: args.leaseToken,
      revisitMs: args.revisitMs,
      outcome: args.outcome,
      now,
    });

    if (settled.status === "stale_lease") {
      await ctx.db.patch(args.runId, {
        staleCompletions: (run?.staleCompletions ?? 0) + 1,
        updatedAt: now,
      });
      await incrementCounter(ctx, "stale_lease_completions", 1, now);
      return { status: "stale_lease" as const };
    }

    if (args.outcome.type === "success") {
      await ctx.db.patch(args.runId, {
        fetched: (run?.fetched ?? 0) + 1,
        battles: (run?.battles ?? 0) + args.outcome.battles,
        updatedAt: now,
      });
      await incrementCounter(ctx, "player_logs_fetched", 1, now);
      await incrementCounter(ctx, "battles_ingested", args.outcome.battles, now);
      await incrementCounter(
        ctx,
        "profile_snapshots",
        args.outcome.profileSnapshotCreated ? 1 : 0,
        now,
      );
    } else {
      await ctx.db.patch(args.runId, {
        failures: (run?.failures ?? 0) + 1,
        note: args.outcome.note ?? run?.note,
        updatedAt: now,
      });
      await incrementCounter(ctx, "api_failures", 1, now);
    }

    return settled;
  },
});

export const settleCrawlBatch = internalMutation({
  args: {
    runId: v.id("brawlPipelineRuns"),
    outcomes: v.array(
      v.object({
        targetId: v.id("brawlCrawlTargets"),
        leaseToken: v.string(),
        revisitMs: v.number(),
        outcome: crawlOutcome,
      }),
    ),
  },
  returns: v.object({
    status: v.union(v.literal("settled"), v.literal("run_inactive")),
    accepted: v.number(),
    stale: v.number(),
  }),
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!isRunActive(run)) return { status: "run_inactive" as const, accepted: 0, stale: 0 };

    const now = Date.now();
    const targets = await Promise.all(args.outcomes.map((item) => ctx.db.get(item.targetId)));
    let accepted = 0;
    let stale = 0;
    let fetched = 0;
    let battles = 0;
    let snapshots = 0;
    let failures = 0;
    let lastNote: string | undefined;

    for (let idx = 0; idx < args.outcomes.length; idx += 1) {
      const item = args.outcomes[idx];
      const target = targets[idx];
      if (!target) {
        stale += 1;
        continue;
      }
      const settled = await applyTargetSettlement(ctx, {
        runId: args.runId,
        target,
        leaseToken: item.leaseToken,
        revisitMs: item.revisitMs,
        outcome: item.outcome,
        now,
      });
      if (settled.status === "stale_lease") {
        stale += 1;
        continue;
      }
      accepted += 1;
      if (item.outcome.type === "success") {
        fetched += 1;
        battles += item.outcome.battles;
        if (item.outcome.profileSnapshotCreated) snapshots += 1;
      } else {
        failures += 1;
        if (item.outcome.note) lastNote = item.outcome.note;
      }
    }

    await ctx.db.patch(args.runId, {
      fetched: (run?.fetched ?? 0) + fetched,
      battles: (run?.battles ?? 0) + battles,
      failures: (run?.failures ?? 0) + failures,
      staleCompletions: (run?.staleCompletions ?? 0) + stale,
      note: lastNote ?? run?.note,
      updatedAt: now,
    });
    await incrementCounter(ctx, "player_logs_fetched", fetched, now);
    await incrementCounter(ctx, "battles_ingested", battles, now);
    await incrementCounter(ctx, "profile_snapshots", snapshots, now);
    await incrementCounter(ctx, "api_failures", failures, now);
    await incrementCounter(ctx, "stale_lease_completions", stale, now);

    return { status: "settled" as const, accepted, stale };
  },
});

export const completePipelineRun = internalMutation({
  args: {
    runId: v.id("brawlPipelineRuns"),
    outcome: v.union(v.literal("succeeded"), v.literal("failed")),
    note: v.optional(v.string()),
  },
  returns: v.union(
    v.object({ status: v.literal("completed"), state: pipelineRunState }),
    v.object({ status: v.literal("already_completed"), state: pipelineRunState }),
    v.object({ status: v.literal("missing") }),
  ),
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!run) return { status: "missing" as const };
    if (!isRunActive(run)) {
      return {
        status: "already_completed" as const,
        state: run.state ?? (run.ok ? "succeeded" : "failed"),
      };
    }

    const now = Date.now();
    const failed = args.outcome === "failed";
    await ctx.db.patch(args.runId, {
      state: args.outcome,
      ok: !failed,
      finishedAt: now,
      updatedAt: now,
      note: args.note ?? run.note,
      failures: (run.failures ?? 0) + (failed ? 1 : 0),
    });
    await incrementCounter(ctx, failed ? "pipeline_runs_failed" : "pipeline_runs_succeeded", 1, now);
    return { status: "completed" as const, state: args.outcome };
  },
});

const retentionCategory = v.union(
  v.literal("battles"),
  v.literal("fetchLogs"),
  v.literal("runs"),
  v.literal("snapshots"),
  v.literal("rosters"),
  v.literal("playerBattles"),
  v.literal("dailyBrawlerStats"),
  v.literal("dailyMatchups"),
  v.literal("clubSnapshots"),
  v.literal("clubMemberSnapshots"),
  v.literal("clubActivityEvents"),
  v.literal("playerCache"),
  v.literal("playerDirectory"),
  v.literal("publicCache"),
  v.literal("apiBudgets"),
  v.literal("apiTelemetry"),
);

type ExpiredRow = { _id: Id<TableNames> };

/** One bounded, indexed read of the oldest expired rows in a category. */
async function expiredRows(
  ctx: MutationCtx,
  category: RetentionCategory,
  now: number,
  limit: number,
): Promise<ExpiredRow[]> {
  const cutoffs = retentionCutoffs(now);
  switch (category) {
    case "battles": {
      // Never delete a ledger row the deferred fold has not consumed yet.
      const fold = await ctx.db.query("brawlFoldState").first();
      const cutoff = fold ? Math.min(cutoffs.battleCutoff, fold.cursor) : cutoffs.battleCutoff;
      return ctx.db
        .query("brawlSeenBattles")
        .withIndex("by_creation_time", (q) => q.lt("_creationTime", cutoff))
        .take(limit);
    }
    case "fetchLogs":
      return ctx.db
        .query("brawlApiFetchLogs")
        .withIndex("by_fetched_at", (q) => q.lt("fetchedAt", cutoffs.telemetryCutoff))
        .take(limit);
    case "runs":
      return ctx.db
        .query("brawlPipelineRuns")
        .withIndex("by_started_at", (q) => q.lt("startedAt", cutoffs.telemetryCutoff))
        .take(limit);
    case "snapshots":
      return ctx.db
        .query("playerSnapshots")
        .withIndex("by_recorded_at", (q) => q.lt("recordedAt", cutoffs.snapshotCutoff))
        .take(limit);
    case "rosters":
      // Rosters are no longer written or read, so every row is expired.
      return ctx.db.query("playerSnapshotRosters").take(limit);
    case "playerBattles":
      return ctx.db
        .query("playerBattles")
        .withIndex("by_creation_time", (q) => q.lt("_creationTime", cutoffs.playerBattleCutoff))
        .take(limit);
    case "dailyBrawlerStats":
      return ctx.db
        .query("dailyMapBrawlerStats")
        .withIndex("by_creation_time", (q) => q.lt("_creationTime", cutoffs.dailyStatsCutoff))
        .take(limit);
    case "dailyMatchups":
      return ctx.db
        .query("dailyBrawlerMatchups")
        .withIndex("by_creation_time", (q) => q.lt("_creationTime", cutoffs.dailyMatchupCutoff))
        .take(limit);
    case "clubSnapshots":
      return ctx.db
        .query("brawlClubSnapshots")
        .withIndex("by_recorded_at", (q) => q.lt("recordedAt", cutoffs.clubHistoryCutoff))
        .take(limit);
    case "clubMemberSnapshots":
      return ctx.db
        .query("brawlClubMemberSnapshots")
        .withIndex("by_recorded_at", (q) => q.lt("recordedAt", cutoffs.clubHistoryCutoff))
        .take(limit);
    case "clubActivityEvents":
      return ctx.db
        .query("brawlClubActivityEvents")
        .withIndex("by_recorded_at", (q) => q.lt("recordedAt", cutoffs.clubHistoryCutoff))
        .take(limit);
    case "playerCache":
      return ctx.db
        .query("brawlPlayerCache")
        .withIndex("by_updated_at", (q) => q.lt("updatedAt", cutoffs.playerCacheCutoff))
        .take(limit);
    case "playerDirectory":
      return ctx.db
        .query("brawlPlayerDirectory")
        .withIndex("by_updated_at", (q) => q.lt("updatedAt", cutoffs.playerDirectoryCutoff))
        .take(limit);
    case "publicCache":
      return ctx.db
        .query("brawlPublicCache")
        .withIndex("by_stale_until", (q) => q.lt("staleUntil", now))
        .take(limit);
    case "apiBudgets":
      return ctx.db
        .query("brawlApiBudgets")
        .withIndex("by_bucket_started_at", (q) => q.lt("bucketStartedAt", now - 2 * 60 * 60 * 1_000))
        .take(limit);
    case "apiTelemetry":
      return ctx.db
        .query("brawlApiTelemetryBuckets")
        .withIndex("by_bucket_started_at", (q) => q.lt("bucketStartedAt", cutoffs.telemetryCutoff))
        .take(limit);
  }
}

/**
 * Deletes one batch of expired rows from a single category. The prune action
 * calls it once per category per pass, so every category gets its own
 * transaction and a failure in one cannot roll back the others.
 */
export const retainPipelineData = internalMutation({
  args: {
    runId: v.id("brawlPipelineRuns"),
    category: retentionCategory,
  },
  returns: v.union(
    v.object({ status: v.literal("deleted"), deleted: v.number(), more: v.boolean() }),
    v.object({ status: v.literal("run_inactive"), deleted: v.number(), more: v.boolean() }),
  ),
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!isRunActive(run)) {
      return { status: "run_inactive" as const, deleted: 0, more: false };
    }

    const now = Date.now();
    const limit = RETENTION_BATCH_ROWS[args.category];
    const rows = await expiredRows(ctx, args.category, now, limit);

    const deleted = rows.length;
    for (const row of rows) await ctx.db.delete(row._id);

    await incrementCounter(ctx, "retention_rows_deleted", deleted, now);
    return { status: "deleted" as const, deleted, more: rows.length === limit };
  },
});

export const pipelineStatus = query({
  args: { now: v.number() },
  returns: v.object({
    now: v.number(),
    counters: v.array(v.object({ name: v.string(), value: v.number(), updatedAt: v.number() })),
    targets: v.object({ total: v.number(), due: v.number(), expiring: v.number(), capped: v.boolean() }),
    battlesLast24Hours: v.object({ count: v.number(), capped: v.boolean() }),
    apiCallsLastHour: v.object({
      total: v.number(),
      failures: v.number(),
      rateLimited: v.number(),
      serverErrors: v.number(),
      capped: v.boolean(),
      windowStartedAt: v.number(),
    }),
    controls: v.object({
      crawlerEnabled: v.boolean(),
      publicUpstreamEnabled: v.boolean(),
      crawlHourlyLimit: v.number(),
      publicHourlyLimit: v.number(),
      crawlReserved: v.number(),
      publicReserved: v.number(),
    }),
    recentRuns: v.array(v.object({
      id: v.id("brawlPipelineRuns"),
      job: v.string(),
      startedAt: v.number(),
      finishedAt: v.optional(v.number()),
      ok: v.boolean(),
      state: v.optional(pipelineRunState),
      claimed: v.optional(v.number()),
      staleCompletions: v.optional(v.number()),
      note: v.optional(v.string()),
      discovered: v.optional(v.number()),
      added: v.optional(v.number()),
      directorySightings: v.optional(v.number()),
      fetched: v.optional(v.number()),
      battles: v.optional(v.number()),
      failures: v.optional(v.number()),
    })),
  }),
  handler: async (ctx, args) => {
    const now = args.now;
    const windowStartedAt = hourBucket(now);
    const crawlBudgetKey = `crawl:${windowStartedAt}`;
    const publicBudgetKey = `public:${windowStartedAt}`;
    const [counters, targetProbe, dueProbe, battleProbe, telemetryProbe, crawlBudget, publicBudget, recentRuns] = await Promise.all([
      ctx.db.query("brawlPipelineCounters").take(50),
      ctx.db.query("brawlCrawlTargets").take(251),
      ctx.db
        .query("brawlCrawlTargets")
        .withIndex("by_due", (q) => q.eq("disabled", false).lte("nextDueAt", now))
        .take(251),
      ctx.db
        .query("brawlSeenBattles")
        .withIndex("by_creation_time", (q) => q.gte("_creationTime", now - 24 * 60 * 60 * 1_000))
        .take(251),
      ctx.db
        .query("brawlApiTelemetryBuckets")
        .withIndex("by_bucket_started_at", (q) => q.gte("bucketStartedAt", now - 60 * 60 * 1_000))
        .take(201),
      ctx.db.query("brawlApiBudgets").withIndex("by_key", (q) => q.eq("key", crawlBudgetKey)).unique(),
      ctx.db.query("brawlApiBudgets").withIndex("by_key", (q) => q.eq("key", publicBudgetKey)).unique(),
      ctx.db.query("brawlPipelineRuns").withIndex("by_started_at").order("desc").take(20),
    ]);

    const recentTelemetry = telemetryProbe.slice(0, 200);

    return {
      now,
      counters: counters.map(({ name, value, updatedAt }) => ({ name, value, updatedAt })),
      targets: {
        total: Math.min(targetProbe.length, 250),
        due: Math.min(dueProbe.length, 250),
        expiring: targetProbe.slice(0, 250).filter((row) =>
          !row.disabled && row.expiresAt !== undefined && row.expiresAt <= now + 24 * 60 * 60 * 1_000
        ).length,
        capped: targetProbe.length > 250 || dueProbe.length > 250,
      },
      battlesLast24Hours: {
        count: Math.min(battleProbe.length, 250),
        capped: battleProbe.length > 250,
      },
      apiCallsLastHour: {
        total: recentTelemetry.reduce((sum, row) => sum + row.calls, 0),
        failures: recentTelemetry.reduce((sum, row) => sum + row.failures, 0),
        rateLimited: recentTelemetry.reduce((sum, row) => sum + row.rateLimited, 0),
        serverErrors: recentTelemetry.reduce((sum, row) => sum + row.serverErrors, 0),
        capped: telemetryProbe.length > 200,
        windowStartedAt,
      },
      controls: {
        crawlerEnabled: envEnabled(process.env.BRAWL_CRAWLER_ENABLED),
        publicUpstreamEnabled: envEnabled(process.env.BRAWL_PUBLIC_API_ENABLED),
        crawlHourlyLimit: boundedInteger(process.env.BRAWL_CRAWL_MAX_CALLS_PER_HOUR, 500, 0, 10_000),
        publicHourlyLimit: boundedInteger(process.env.BRAWL_PUBLIC_MAX_CALLS_PER_HOUR, 1_000, 0, 20_000),
        crawlReserved: crawlBudget?.reserved ?? 0,
        publicReserved: publicBudget?.reserved ?? 0,
      },
      recentRuns: recentRuns.map((run) => ({
        id: run._id,
        job: run.job,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
        ok: run.ok,
        state: run.state,
        claimed: run.claimed,
        staleCompletions: run.staleCompletions,
        note: run.note,
        discovered: run.discovered,
        added: run.added,
        directorySightings: run.directorySightings,
        fetched: run.fetched,
        battles: run.battles,
        failures: run.failures,
      })),
    };
  },
});
