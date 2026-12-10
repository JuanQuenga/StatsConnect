import { useMemo, useState } from "react";
import { Badge, Button, DataTable, EmptyState, Entity, SectionHeader, Select, type DataTableColumn } from "@statsconnect/site-ui";
import { DeckStrip } from "@/components/network/DeckStrip";
import { battleModeLabel } from "@/lib/clash/battles";
import type { Battle } from "@/lib/clash/domain";
import { useI18n } from "@/lib/i18n";

type ResultFilter = "all" | "Win" | "Loss";
const PREVIEW = 10;

export function formatTrophyChange(value?: number): string | undefined {
  if (value === undefined) return undefined;
  return `${value > 0 ? "+" : ""}${value.toLocaleString()}`;
}

function towerSummary(king?: number | null, princess?: number[] | null): string | undefined {
  const parts: string[] = [];
  if (typeof king === "number") parts.push(`King ${king.toLocaleString()} HP`);
  if (princess?.length) parts.push(`Princess ${princess.map((value) => value.toLocaleString()).join(" / ")} HP`);
  return parts.length ? parts.join(" · ") : undefined;
}

/**
 * The battle log as one DataTable: result, opponent, both decks, crowns and
 * trophy change. Mobile keeps result, opponent and the trophy change; decks
 * and tower details fold into the row's detail.
 */
export function BattleTable({ battles, playerName }: { battles: Battle[]; playerName: string }) {
  const { t } = useI18n();
  const [result, setResult] = useState<ResultFilter>("all");
  const [mode, setMode] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const modes = useMemo(() => [...new Set(battles.map((battle) => battleModeLabel(battle.mode)))], [battles]);
  const visible = battles.filter((battle) => (result === "all" || battle.result === result) && (mode === "all" || battleModeLabel(battle.mode) === mode));
  const shown = showAll ? visible : visible.slice(0, PREVIEW);
  const wins = battles.filter((battle) => battle.result === "Win").length;
  const losses = battles.filter((battle) => battle.result === "Loss").length;

  const columns = useMemo<DataTableColumn<Battle>[]>(() => [
    {
      key: "result",
      header: <span className="sc-visually-hidden">Result</span>,
      role: "rank",
      width: "52px",
      cell: (battle) => (
        <Badge tone={battle.result === "Win" ? "positive" : battle.result === "Loss" ? "negative" : "neutral"} aria-label={battle.result}>
          {battle.result === "Win" ? "W" : battle.result === "Loss" ? "L" : "D"}
        </Badge>
      ),
    },
    {
      key: "opponent",
      header: "Opponent",
      role: "entity",
      cell: (battle) => (
        <Entity
          name={battle.opponent}
          href={battle.opponentTag ? `/players/${battle.opponentTag.replace(/^#/, "")}` : undefined}
          sub={<span title={battle.time ? `${battle.date} · ${battle.time}` : battle.date}>{battleModeLabel(battle.mode)}</span>}
        />
      ),
    },
    {
      key: "deck",
      header: `${playerName}`,
      detailLabel: `${playerName}'s deck`,
      role: "text",
      width: "236px",
      cell: (battle) => battle.deck.length
        ? <DeckStrip cards={battle.deck} tower={battle.supportCards?.[0]} size="sm" label={`${playerName}'s deck`} className="cr-deck--battle" />
        : <span className="sc-muted">Deck not shown</span>,
    },
    {
      key: "score",
      header: "Crowns",
      role: "metric",
      width: "72px",
      cell: (battle) => {
        const towers = [towerSummary(battle.kingTowerHitPoints, battle.princessTowersHitPoints), towerSummary(battle.opponentKingTowerHitPoints, battle.opponentPrincessTowersHitPoints)];
        const title = towers.some(Boolean) ? `Towers left — ${playerName}: ${towers[0] ?? "—"}; ${battle.opponent}: ${towers[1] ?? "—"}` : undefined;
        return <span className="sc-num" title={title}>{battle.crowns[0]}–{battle.crowns[1]}</span>;
      },
    },
    {
      key: "opponentDeck",
      header: "Opponent deck",
      role: "text",
      width: "236px",
      cell: (battle) => battle.opponentDeck?.length
        ? <DeckStrip cards={battle.opponentDeck} tower={battle.opponentSupportCards?.[0]} size="sm" label={`${battle.opponent}'s deck`} className="cr-deck--battle" />
        : <span className="sc-muted">Deck not shown</span>,
    },
    {
      key: "trophies",
      header: t("profile.trophies"),
      role: "metric",
      primary: true,
      width: "80px",
      cell: (battle) => {
        const change = formatTrophyChange(battle.trophyChange);
        if (!change) return <span className="sc-muted">—</span>;
        return <span className={`cr-delta cr-delta--${(battle.trophyChange ?? 0) > 0 ? "up" : (battle.trophyChange ?? 0) < 0 ? "down" : "flat"}`}>{change}</span>;
      },
    },
  ], [playerName, t]);

  return (
    <section className="sc-stack" aria-labelledby="profile-battles">
      <SectionHeader
        id="profile-battles"
        title="Battle log"
        action={(
          <span className="cr-row-actions cr-row-actions--start">
            <span className="sc-caption sc-num">{battles.length} recent · {wins}W {losses}L</span>
            <Select<ResultFilter> size="sm" label="Result" value={result} onValueChange={setResult} options={[{ value: "all", label: "All" }, { value: "Win", label: "Wins" }, { value: "Loss", label: "Losses" }]} />
            {modes.length > 1 ? (
              <Select size="sm" label="Mode" value={mode} onValueChange={setMode} options={[{ value: "all", label: "All modes" }, ...modes.map((item) => ({ value: item, label: item }))]} />
            ) : null}
          </span>
        )}
      />
      {!battles.length ? (
        <EmptyState title="No recent battles" detail="The API did not return any battles for this player." />
      ) : !visible.length ? (
        <EmptyState compact title="No battles match these filters." />
      ) : (
        <DataTable
          className="cr-battle-table"
          columns={columns}
          rows={shown}
          getRowKey={(battle, index) => `${battle.date}-${battle.time}-${battle.opponent}-${index}`}
          caption="Battle log"
          stickyHeader={false}
          expandLabel={(battle) => `Battle details: ${battle.result} vs ${battle.opponent}`}
        />
      )}
      {visible.length > PREVIEW ? (
        <Button size="sm" variant="ghost" className="cr-center" onClick={() => setShowAll((value) => !value)}>
          {showAll ? "Show fewer battles" : `Show all ${visible.length} battles`}
        </Button>
      ) : null}
    </section>
  );
}
