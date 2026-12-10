import { ArrowDownRight, ArrowUpRight, Crown, Flame } from "lucide-react";
import type { ReactNode } from "react";
import { Card, Skeleton } from "@statsconnect/site-ui";
import { formatPercent } from "@/lib/format";
import { useI18n, type Translator } from "@/lib/i18n";
import type { TrophyBucket } from "@/lib/meta";
import type { BoardRow, MetaHighlights } from "@/lib/meta-board";
import type { MetaTrendWindow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BrawlerPortrait, brawlerName, signed, type MetaLookups } from "./shared";

type Tone = "gold" | "teal" | "rose" | "blue";
const TONES: Record<Tone, string> = {
  gold: "text-rank-1",
  teal: "text-positive",
  rose: "text-negative",
  blue: "text-info",
};

export function MetaPulse({ highlights, lookups, onSelect }: { highlights: MetaHighlights; lookups: MetaLookups; onSelect: (id: number) => void }) {
  const { t } = useI18n();
  const tiles: Array<{ key: string; label: string; icon: ReactNode; tone: Tone; row: BoardRow | null; stat: (row: BoardRow) => string; empty: string }> = [
    { key: "best", label: t("meta.bestPick"), icon: <Crown />, tone: "gold", row: highlights.best, stat: (row) => t("meta.statWin", { rate: formatPercent(row.winRate) }), empty: t("meta.notEnoughPicks") },
    { key: "picked", label: t("meta.mostPicked"), icon: <Flame />, tone: "blue", row: highlights.mostPicked, stat: (row) => t("meta.statUse", { rate: formatPercent(row.useRate) }), empty: t("meta.notEnoughPicks") },
    { key: "riser", label: t("meta.biggestRiser"), icon: <ArrowUpRight />, tone: "teal", row: highlights.riser, stat: (row) => t("meta.statDelta", { delta: signed(row.useDelta ?? 0) }), empty: t("meta.needsPrevious") },
    { key: "faller", label: t("meta.biggestFaller"), icon: <ArrowDownRight />, tone: "rose", row: highlights.faller, stat: (row) => t("meta.statDelta", { delta: signed(row.useDelta ?? 0) }), empty: t("meta.needsPrevious") },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((tile) => {
        const body = (
          <>
            <span className="flex items-center gap-1.5 text-label uppercase text-muted-foreground [&_svg]:size-3.5">
              <span className={TONES[tile.tone]}>{tile.icon}</span>
              {tile.label}
            </span>
            <span className="mt-2 flex items-center gap-3">
              {tile.row ? <BrawlerPortrait id={tile.row.brawlerId} name="" className="size-10" /> : <span className="size-10 shrink-0 rounded-md border border-dashed border-input" />}
              <span className="min-w-0">
                <span className="block truncate text-title font-semibold">{tile.row ? brawlerName(lookups, tile.row.brawlerId) : "—"}</span>
                <span className={cn("block text-caption tabular-nums", tile.row ? TONES[tile.tone] : "text-muted-foreground")}>{tile.row ? tile.stat(tile.row) : tile.empty}</span>
              </span>
            </span>
          </>
        );
        return tile.row ? (
          <Card
            key={tile.key}
            as="button"
            onClick={() => onSelect(tile.row!.brawlerId)}
            className="cursor-pointer p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {body}
          </Card>
        ) : (
          <Card key={tile.key} className="p-3">{body}</Card>
        );
      })}
    </div>
  );
}

export function MetaPulseSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, index) => (
        <Card key={index} className="p-3">
          <Skeleton width={96} />
          <div className="mt-2 flex items-center gap-3"><Skeleton shape="block" width={40} height={40} /><div className="flex flex-1 flex-col gap-2"><Skeleton width="70%" /><Skeleton width="50%" /></div></div>
        </Card>
      ))}
    </div>
  );
}

/** Builds the 2–4 sentence plain-language read of the current meta. */
export function summarySentences({
  highlights,
  lookups,
  modeName,
  trophy,
  window: trendWindow,
  t,
}: {
  highlights: MetaHighlights;
  lookups: MetaLookups;
  modeName?: string;
  trophy: TrophyBucket;
  window: MetaTrendWindow;
  t: Translator;
}) {
  const name = (row: BoardRow) => brawlerName(lookups, row.brawlerId);
  const [first, second] = highlights.leaders;
  if (!first) return [t("meta.summaryEmpty")];
  const scope = modeName || t("meta.scopeAll");
  const range = trophy === "all" ? t("meta.rangeAll") : t("meta.rangeBucket", { range: trophy });
  const sentences = [
    second
      ? t("meta.summaryLeadTwo", { first: name(first), second: name(second), scope, range, firstRate: formatPercent(first.winRate), secondRate: formatPercent(second.winRate) })
      : t("meta.summaryLeadOne", { first: name(first), scope, range, firstRate: formatPercent(first.winRate) }),
  ];
  const popular = highlights.mostPicked;
  if (popular && !highlights.leaders.includes(popular)) {
    sentences.push(t(popular.winRate >= 50 ? "meta.summaryPopularStrong" : "meta.summaryPopularWeak", { name: name(popular), use: formatPercent(popular.useRate), win: formatPercent(popular.winRate) }));
  }
  if (highlights.gem) {
    sentences.push(t("meta.summaryGem", { name: name(highlights.gem), win: formatPercent(highlights.gem.winRate), use: formatPercent(highlights.gem.useRate) }));
  }
  const { riser, faller } = highlights;
  const days = trendWindow;
  if (trendWindow === "all" || (!riser && !faller)) sentences.push(t("meta.summaryNoMovement"));
  else if (riser && faller) sentences.push(t("meta.summaryMovement", { days, riser: name(riser), riserDelta: signed(riser.useDelta ?? 0), faller: name(faller), fallerDelta: signed(faller.useDelta ?? 0) }));
  else if (riser) sentences.push(t("meta.summaryRiserOnly", { days, riser: name(riser), riserDelta: signed(riser.useDelta ?? 0) }));
  else if (faller) sentences.push(t("meta.summaryFallerOnly", { days, faller: name(faller), fallerDelta: signed(faller.useDelta ?? 0) }));
  return sentences;
}
