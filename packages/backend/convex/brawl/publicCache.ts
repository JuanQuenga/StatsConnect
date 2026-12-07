import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type ActionCtx } from "../_generated/server";
import { boundedInteger, envEnabled, envSeconds } from "./controls";
import {
  createBrawlUpstreamIntake,
  normalizeBrawlTag,
  type BrawlUpstreamErrorCode,
  type BrawlUpstreamSource,
  type BrawlUpstreamTelemetryEvent,
} from "./upstreamIntake";

declare const process: { env: Record<string, string | undefined> };

export type TelemetryEventPayload = {
  operation: string;
  consumer: "crawler" | "interactive";
  outcome: "success" | "upstream_rejected" | "transport_failure" | "configuration_error";
  status?: number;
  fetchedAt: number;
  runId?: Id<"brawlPipelineRuns">;
  source: BrawlUpstreamSource;
  durationMs: number;
  errorCode?: BrawlUpstreamErrorCode;
};

export function telemetryOutcome(
  event: BrawlUpstreamTelemetryEvent,
): TelemetryEventPayload["outcome"] {
  if (event.ok) return "success";
  if (event.errorCode === "not_configured") return "configuration_error";
  if (event.errorCode === "unavailable") return "transport_failure";
  return "upstream_rejected";
}

export function createBufferedIntake(
  ctx: ActionCtx,
  options: { consumer: "crawler" | "interactive"; runId?: Id<"brawlPipelineRuns"> },
) {
  const buffer: TelemetryEventPayload[] = [];
  const intake = createBrawlUpstreamIntake({
    telemetry: async (event) => {
      buffer.push({
        operation: event.endpoint,
        consumer: options.consumer,
        outcome: telemetryOutcome(event),
        source: event.source,
        durationMs: event.durationMs,
        fetchedAt: Date.now(),
        ...(options.runId ? { runId: options.runId } : {}),
        ...(event.status > 0 ? { status: event.status } : {}),
        ...(event.errorCode ? { errorCode: event.errorCode } : {}),
      });
    },
  });
  const flushTelemetry = async () => {
    if (buffer.length === 0) return;
    const events = buffer.splice(0, buffer.length);
    try {
      await ctx.runMutation(internal.brawl.pipeline.recordTelemetryBatch, { events });
    } catch {
      // Telemetry failures must never break caller responses.
    }
  };
  return { intake, flushTelemetry };
}

export const getCachedPublic = internalQuery({
  args: { key: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      payload: v.string(),
      fetchedAt: v.number(),
      expiresAt: v.number(),
      staleUntil: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("brawlPublicCache")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .unique();
    if (!existing) return null;
    return {
      payload: existing.payload,
      fetchedAt: existing.fetchedAt,
      expiresAt: existing.expiresAt,
      staleUntil: existing.staleUntil,
    };
  },
});

export const putCachedPublic = internalMutation({
  args: {
    key: v.string(),
    payload: v.string(),
    fetchedAt: v.number(),
    expiresAt: v.number(),
    staleUntil: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("brawlPublicCache")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        payload: args.payload,
        fetchedAt: args.fetchedAt,
        expiresAt: args.expiresAt,
        staleUntil: args.staleUntil,
      });
    } else {
      await ctx.db.insert("brawlPublicCache", args);
    }
    return null;
  },
});

type HubProfileSummaryResult =
  | { ok: true; rawPlayerJson: string; fetchedAt: number }
  | { ok: false; status: number; code: string; message: string };

export const fetchHubProfileSummary = internalAction({
  args: { tag: v.string() },
  returns: v.union(
    v.object({
      ok: v.literal(true),
      rawPlayerJson: v.string(),
      fetchedAt: v.number(),
    }),
    v.object({
      ok: v.literal(false),
      status: v.number(),
      code: v.string(),
      message: v.string(),
    }),
  ),
  handler: async (ctx, args): Promise<HubProfileSummaryResult> => {
    const tag = normalizeBrawlTag(args.tag);
    if (!tag) {
      return {
        ok: false as const,
        status: 400,
        code: "INVALID_TAG",
        message: "That Brawl Stars player tag is not valid.",
      };
    }

    const profileTtlMs =
      envSeconds(
        process.env,
        ["BRAWL_PLAYER_PROFILE_CACHE_SECONDS", "BRAWL_PROFILE_CACHE_TTL_SECONDS"],
        15 * 60,
      ) * 1_000;
    const now = Date.now();
    const cached: {
      profileJson?: string;
      profileFetchedAt?: number;
      battleLogJson?: string;
      battleLogFetchedAt?: number;
      updatedAt: number;
    } | null = await ctx.runQuery(internal.brawl.players.getPlayerCache, { tag });
    if (
      cached?.profileJson &&
      cached.profileFetchedAt !== undefined &&
      cached.profileFetchedAt > now - profileTtlMs
    ) {
      return {
        ok: true as const,
        rawPlayerJson: cached.profileJson,
        fetchedAt: cached.profileFetchedAt,
      };
    }

    const { intake, flushTelemetry } = createBufferedIntake(ctx, { consumer: "interactive" });
    try {
      const claim: {
        profileJson?: string;
        battleLogJson?: string;
        fetchProfile: boolean;
        fetchBattleLog: boolean;
        limited: boolean;
        inFlight: boolean;
      } = await ctx.runMutation(internal.brawl.players.claimPlayerCache, {
        tag,
        profileTtlMs,
        battleLogTtlMs: 0,
        leaseMs: 60_000,
        budgetLimit: boundedInteger(process.env.BRAWL_PUBLIC_MAX_CALLS_PER_HOUR, 1_000, 0, 20_000),
        upstreamEnabled:
          envEnabled(process.env.BRAWL_PUBLIC_API_ENABLED) && intake.official.isConfigured(),
        skipBattleLog: true,
      });

      let profileRawText: string | undefined;
      let profileError: { status: number; message: string } | null = null;
      let fetchedAt = now;

      if (claim.fetchProfile) {
        const profileResult = await intake.official.player(tag);
        if (profileResult.ok) {
          profileRawText = JSON.stringify(profileResult.rawPayload);
          fetchedAt = Date.now();
          try {
            await ctx.runMutation(internal.brawl.players.recordProfile, profileResult.value);
          } catch {
            // Best-effort snapshot/directory enrichment.
          }
        } else if (profileResult.error.code === "not_found") {
          profileError = { status: 404, message: "No Brawl Stars profile was found for that tag." };
        } else {
          profileError = { status: profileResult.status || 502, message: profileResult.error.message };
        }

        await ctx.runMutation(internal.brawl.players.completePlayerCache, {
          tag,
          profileAttempted: true,
          battleLogAttempted: false,
          ...(profileRawText !== undefined ? { profileJson: profileRawText } : {}),
        });
      }

      const effective = profileRawText ?? claim.profileJson ?? null;
      if (effective !== null) {
        return {
          ok: true as const,
          rawPlayerJson: effective,
          fetchedAt,
        };
      }

      if (profileError) {
        return {
          ok: false as const,
          status: profileError.status,
          code: profileError.status === 404 ? "PROFILE_NOT_FOUND" : profileError.status === 503 ? "NOT_CONFIGURED" : "UPSTREAM_UNAVAILABLE",
          message: profileError.message,
        };
      }

      return {
        ok: false as const,
        status: claim.limited ? 429 : 502,
        code: claim.limited ? "RATE_LIMITED" : "UPSTREAM_UNAVAILABLE",
        message: claim.limited
          ? "Brawl Stars is rate-limiting requests. Try again shortly."
          : "Brawl Stars stats are temporarily unavailable.",
      };
    } finally {
      await flushTelemetry();
    }
  },
});
