import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import { action } from "../_generated/server";
import { isProfileSummary } from "./adapters/guards";
import { getAdapter } from "./adapters/registry";
import { normalizeTag } from "./adapters/tags";
import {
  AdapterError,
  type AdapterResult,
  type ProfileSummary,
} from "./adapters/types";
import { readThrough } from "./cacheAccess";
import { ownerKey } from "./model";
import { gameIdValidator, summaryResultValidator } from "./validators";

function publicTag(input: string): string {
  try {
    return normalizeTag(input);
  } catch (error) {
    if (error instanceof AdapterError) {
      throw new ConvexError({ code: error.code, message: error.message });
    }
    throw error;
  }
}

export const preview = action({
  args: { viewerId: v.string(), game: gameIdValidator, playerTag: v.string() },
  returns: summaryResultValidator,
  handler: async (ctx, args): Promise<AdapterResult<ProfileSummary>> => {
    const tag = publicTag(args.playerTag);
    const identity = await ctx.auth.getUserIdentity();
    // Authenticated callers throttle on their Clerk subject so a rotating
    // viewerId cannot evade the per-account limit; the account prefix keeps
    // these keys out of ownerKey's guest UUID validation. Anonymous callers
    // fall back to the client key plus a shared global window that bounds
    // total upstream proxy traffic even when keys are spoofed.
    const throttleKey = identity ? `account:${identity.subject}` : ownerKey(args.viewerId);
    await ctx.runMutation(internal.hub.internal.connectThrottle.checkAndRecord, {
      ownerKey: throttleKey,
    });
    if (!identity) {
      await ctx.runMutation(internal.hub.internal.connectThrottle.checkAndRecordGlobal, {});
    }
    const adapter = getAdapter(args.game);
    const { result, synced } = await readThrough(ctx, {
      game: args.game,
      playerTag: tag,
      resource: "summary",
      guard: isProfileSummary,
      touchActivity: true,
      load: () => adapter.getProfileSummary(tag, ctx),
    });
    if (identity && !synced) {
      try {
        await ctx.runMutation(internal.hub.internal.watchTargets.touchPlayerTarget, {
          game: args.game,
          tag,
          now: Date.now(),
          notBefore: result.cache.expiresAt,
        });
      } catch {
        // Best-effort watch target touch on cache-hit preview.
      }
    }
    return result;
  },
});
