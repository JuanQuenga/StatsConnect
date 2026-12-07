import type { MutationCtx } from "../_generated/server";
import { CLASH_FLUSH_BATCH_SIZE, type ClashFoldDeltas } from "./foldPolicy";
import { cardSummaryFreezeAt } from "./summaryPolicy";

async function inChunks<T>(items: T[], size: number, fn: (batch: T[]) => Promise<void>): Promise<void> {
  for (let index = 0; index < items.length; index += size) {
    await fn(items.slice(index, index + size));
  }
}

/** Applies folded deck, card, tower, and matchup deltas in bounded parallel batches. */
export async function applyClashDeltas(
  ctx: MutationCtx,
  deltas: ClashFoldDeltas,
  now: number,
): Promise<void> {
  await inChunks([...deltas.deckDeltas.values()], CLASH_FLUSH_BATCH_SIZE, async (batch) => {
    const existingRows = await Promise.all(
      batch.map((delta) =>
        ctx.db
          .query("deckStats")
          .withIndex("by_day_and_mode_and_deck", (q) =>
            q.eq("day", delta.day).eq("mode", delta.mode).eq("deckHash", delta.deckHash)
          )
          .unique(),
      ),
    );
    await Promise.all(
      batch.map((delta, idx) => {
        const existing = existingRows[idx];
        if (existing) {
          return ctx.db.patch(existing._id, {
            uses: existing.uses + delta.uses,
            wins: existing.wins + delta.wins,
            crowns: existing.crowns + delta.crowns,
            trophySum: (existing.trophySum ?? 0) + delta.trophySum,
            trophySamples: (existing.trophySamples ?? 0) + delta.trophySamples,
            arenaIds: [...new Set([...(existing.arenaIds ?? []), ...delta.arenaIds])],
            arenaNames: [...new Set([...(existing.arenaNames ?? []), ...delta.arenaNames])]
          });
        }
        return ctx.db.insert("deckStats", {
          ...delta,
          arenaIds: [...delta.arenaIds],
          arenaNames: [...delta.arenaNames]
        });
      }),
    );
  });

  await inChunks([...deltas.cardDeltas.values()], CLASH_FLUSH_BATCH_SIZE, async (batch) => {
    const existingRows = await Promise.all(
      batch.map((delta) =>
        ctx.db
          .query("cardStats")
          .withIndex("by_day_and_mode_and_card", (q) =>
            q.eq("day", delta.day).eq("mode", delta.mode).eq("cardId", delta.cardId)
          )
          .unique(),
      ),
    );
    await Promise.all(
      batch.map((delta, idx) => {
        const existing = existingRows[idx];
        if (existing) {
          return ctx.db.patch(existing._id, { uses: existing.uses + delta.uses, wins: existing.wins + delta.wins });
        }
        return ctx.db.insert("cardStats", delta);
      }),
    );
  });

  await inChunks([...deltas.towerDeltas.values()], CLASH_FLUSH_BATCH_SIZE, async (batch) => {
    const existingRows = await Promise.all(
      batch.map((delta) =>
        ctx.db
          .query("towerStats")
          .withIndex("by_day_and_mode_and_tower", (q) =>
            q.eq("day", delta.day).eq("mode", delta.mode).eq("towerCardId", delta.towerCardId)
          )
          .unique(),
      ),
    );
    await Promise.all(
      batch.map((delta, idx) => {
        const existing = existingRows[idx];
        if (existing) {
          return ctx.db.patch(existing._id, { uses: existing.uses + delta.uses, wins: existing.wins + delta.wins });
        }
        return ctx.db.insert("towerStats", delta);
      }),
    );
  });

  await inChunks([...deltas.matchupDeltas.values()], CLASH_FLUSH_BATCH_SIZE, async (batch) => {
    const existingRows = await Promise.all(
      batch.map((delta) =>
        ctx.db
          .query("matchupStats")
          .withIndex("by_day_and_mode_and_deck_hash_and_opp_deck_hash", (q) =>
            q
              .eq("day", delta.day)
              .eq("mode", delta.mode)
              .eq("deckHash", delta.deckHash)
              .eq("oppDeckHash", delta.oppDeckHash)
          )
          .unique(),
      ),
    );
    await Promise.all(
      batch.map((delta, idx) => {
        const existing = existingRows[idx];
        if (existing) {
          return ctx.db.patch(existing._id, {
            uses: existing.uses + delta.uses,
            wins: existing.wins + delta.wins
          });
        }
        return ctx.db.insert("matchupStats", delta);
      }),
    );
  });

  const frozenTouched = [...deltas.touched.values()].filter(({ day }) => now >= cardSummaryFreezeAt(day));
  await inChunks(frozenTouched, CLASH_FLUSH_BATCH_SIZE, async (batch) => {
    const markers = await Promise.all(
      batch.map(({ mode, day }) =>
        ctx.db
          .query("cardSummaryRuns")
          .withIndex("by_mode_and_day", (q) => q.eq("mode", mode).eq("day", day))
          .unique(),
      ),
    );
    await Promise.all(
      markers.map((marker) => {
        if (marker && marker.dirtySince === undefined && marker.computedAt >= cardSummaryFreezeAt(marker.day)) {
          return ctx.db.patch(marker._id, { dirtySince: now });
        }
        return Promise.resolve();
      }),
    );
  });
}
