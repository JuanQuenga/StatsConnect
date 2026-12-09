import { Skeleton, TierList } from "@statsconnect/site-ui";
import { brawlerBorderUrl } from "@/lib/artwork";
import { formatPercent } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { TIERS, type BoardRow } from "@/lib/meta-board";
import { brawlerName, type MetaLookups } from "./shared";

export function MetaTierList({ rows, lookups, selected, onSelect }: { rows: BoardRow[]; lookups: MetaLookups; selected?: number; onSelect: (id: number) => void }) {
  const { t, number } = useI18n();
  const ranked = [...rows].sort((a, b) => b.score - a.score);
  return (
    <TierList
      label={t("meta.tierTitle")}
      emptyLabel="—"
      items={ranked.filter((row) => row.tier).map((row) => {
        const name = brawlerName(lookups, row.brawlerId);
        return {
          key: String(row.brawlerId),
          name,
          icon: brawlerBorderUrl(row.brawlerId),
          meta: formatPercent(row.winRate),
          label: t("meta.brawlerStat", { name, win: formatPercent(row.winRate), use: formatPercent(row.useRate), picks: number(row.picks) }),
          pressed: selected === row.brawlerId,
          onSelect: () => onSelect(row.brawlerId),
          tier: row.tier,
        };
      })}
      getTier={(item) => item.tier}
    />
  );
}

export function MetaTierListSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      {TIERS.map((tier) => <Skeleton key={tier} shape="block" height={52} />)}
    </div>
  );
}
