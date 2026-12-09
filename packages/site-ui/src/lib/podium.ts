export type PodiumTone = "rank-1" | "rank-2" | "rank-3";

/** Podium tint for ranks 1–3, else null. */
export function podiumTone(rank: number | null | undefined): PodiumTone | null {
  if (rank === 1) return "rank-1";
  if (rank === 2) return "rank-2";
  if (rank === 3) return "rank-3";
  return null;
}
