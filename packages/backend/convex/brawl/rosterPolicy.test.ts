import { snapshotScalarsChanged } from "./rosterPolicy.ts";

function equal(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) throw new Error(`${message}: expected ${String(expected)}, received ${String(actual)}`);
}

// Scalar comparison must stay field-accurate: only listed fields count.
const scalars = {
  recordedAt: 1,
  name: "Player",
  trophies: 100,
  highestTrophies: 100,
  expLevel: 10,
  victory3v3: 5,
  soloVictories: 1,
  duoVictories: 2,
  clubTag: "CLAN",
  clubName: "Clan",
  iconId: 3,
  brawlerCount: 2,
  power11Count: 2,
  rankedCurrent: 10,
  rankedCurrentName: "Gold",
  rankedSeasonBest: 12,
  rankedSeasonBestName: "Gold",
  rankedBest: 15,
  rankedBestName: "Mythic"
};
equal(snapshotScalarsChanged(scalars, { ...scalars }), false, "identical scalars are unchanged");
equal(
  snapshotScalarsChanged(scalars, { ...scalars, recordedAt: 2 }),
  false,
  "only recordedAt changing is unchanged",
);
equal(
  snapshotScalarsChanged(scalars, { ...scalars, trophies: 101 }),
  true,
  "a trophy change is detected",
);
equal(
  snapshotScalarsChanged(scalars, { ...scalars, rankedCurrent: undefined }),
  true,
  "a cleared rank is detected",
);

console.log("ok - snapshot scalar comparison");
