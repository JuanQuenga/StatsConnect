import { useState, type ReactNode } from "react";
import { Check, Copy, Star } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  EmptyState,
  Entity,
  RateBar,
  SectionHeader,
  StatCard,
  StatGrid,
  SiteUiLink,
} from "@statsconnect/site-ui";
import { CardImage, FallbackImage } from "@/components/network/CardImage";
import { DeckStrip, deckElixir } from "@/components/network/DeckStrip";
import { copyDeckLink, isUnreportedCard, leagueImage } from "@/lib/clash/assets";
import { analyzePlayerBattles, battleModeLabel } from "@/lib/clash/battles";
import { cardSlug } from "@/lib/clash/cards";
import type { Battle, Card as ClashCard, Chest, PathOfLegendsResult, Player, PlayerAchievement, PlayerBadge } from "@/lib/clash/domain";
import { useI18n, type Locale } from "@/lib/i18n";
import { formatOptionalNumber, optionalNumber } from "@/lib/numbers";
import { publicAsset } from "@/lib/publicAsset";
import { readPlayerStat } from "./profileHeader";

/** Copy the official in-game deck link; the deck builder takes the same IDs. */
function DeckLinkActions({ cards, label }: { cards: ClashCard[]; label: string }) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const ids = cards.filter((card) => !isUnreportedCard(card)).map((card) => card.id).filter((id): id is number => typeof id === "number");
  const link = copyDeckLink(ids);
  if (!link) return null;
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link!);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    window.setTimeout(() => setCopied("idle"), 2200);
  }
  return (
    <span className="cr-row-actions">
      <Button size="sm" variant="primary" href={link} target="_blank" rel="noopener noreferrer" aria-label={`Copy ${label} to Clash Royale`}>Copy to game</Button>
      <Button size="icon-sm" variant="ghost" onClick={() => void copyLink()} aria-label={copied === "copied" ? "Deck link copied" : `Copy ${label} link`}>
        {copied === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      </Button>
      <span className="sc-visually-hidden" role="status" aria-live="polite">{copied === "copied" ? "Deck link copied" : copied === "failed" ? "Copying was blocked" : ""}</span>
    </span>
  );
}

export function CurrentDeckCard({ cards, supportCards = [] }: { cards: ClashCard[]; supportCards?: ClashCard[] }) {
  const { t } = useI18n();
  const known = cards.filter((card) => !isUnreportedCard(card));
  const elixir = deckElixir(cards);
  const cycle = known.map((card) => card.elixir).filter((cost) => cost > 0).sort((a, b) => a - b).slice(0, 4).reduce((total, cost) => total + cost, 0);
  return (
    <Card aria-labelledby="profile-current-deck">
      <CardHeader title={<span id="profile-current-deck">{t("profile.currentDeck")}</span>} action={<DeckLinkActions cards={cards} label="current deck" />} />
      <CardBody className="sc-stack">
        {cards.length ? (
          <>
            <DeckStrip cards={cards} label={t("profile.currentDeck")} className="cr-deck--grid" priority />
            <p className="sc-caption sc-num">
              {elixir ? `${elixir.toFixed(1)} ${t("profile.avgElixir").toLowerCase()}` : "—"} · {cycle} {t("profile.cycle")}
              {supportCards[0] ? <> · Tower Troop: <SiteUiLink className="sc-link-quiet" href={`/cards/${cardSlug(supportCards[0].name)}`}>{supportCards[0].name}</SiteUiLink></> : null}
            </p>
          </>
        ) : <EmptyState compact title={t("player.noDeck")} detail={t("player.noDeckCopy")} />}
      </CardBody>
    </Card>
  );
}

export function ChestsCard({ chests }: { chests: Chest[] }) {
  const { t } = useI18n();
  if (!chests.length) return null;
  return (
    <Card aria-labelledby="profile-chests">
      <CardHeader title={<span id="profile-chests">{t("player.upcomingChests")}</span>} />
      <CardBody className="sc-stack">
        <ul className="cr-chests">
          {chests.map((chest, index) => (
            <li key={`${chest.name}-${index}`} title={chest.name}>
              <FallbackImage sources={[chest.image]} alt={chest.name} width={40} height={40} />
              <span className="sc-caption sc-num">+{chest.index}</span>
            </li>
          ))}
        </ul>
        <p className="sc-caption">+N shows how many reward chests are ahead in this player&rsquo;s cycle. +0 is next.</p>
      </CardBody>
    </Card>
  );
}

type StatItem = { label: string; value: string; hint?: string };

function statGroups(player: Player, catalogCards: ClashCard[], formatNumber: (value: number) => string, locale: Locale) {
  const spanish = locale === "es";
  const stat = (label: string) => readPlayerStat(player.stats, label);
  const num = (label: string, value: number | undefined, hint?: string): StatItem | undefined => value === undefined ? undefined : { label, value: formatNumber(value), hint };
  const wins = stat("Wins");
  const losses = stat("Losses");
  const threeCrowns = stat("3 crown wins");
  const verified = player.currentWinLoseStreak;
  const streak: StatItem | undefined = typeof verified === "number" && Number.isFinite(verified)
    ? { label: spanish ? "Racha actual" : "Current streak", value: verified === 0 ? "0" : `${verified > 0 ? "+" : "−"}${formatNumber(Math.abs(verified))}`, hint: verified === 0 ? (spanish ? "Sin racha" : "No active streak") : `${formatNumber(Math.abs(verified))} ${verified > 0 ? (spanish ? "victorias" : "wins") : (spanish ? "derrotas" : "losses")}` }
    : (() => {
        const fallback = analyzePlayerBattles(player.battles).currentWinStreak;
        return fallback > 0 ? { label: spanish ? "Racha actual" : "Current streak", value: `+${formatNumber(fallback)}`, hint: spanish ? "Victorias seguidas del registro de batallas" : "Consecutive wins in battle log" } : undefined;
      })();
  const groups: Array<{ title: string; stats: StatItem[] }> = [
    {
      title: spanish ? "Carrera" : "Career",
      stats: [
        num(spanish ? "Derrotas" : "Losses", losses),
        num(spanish ? "Batallas" : "Battles", stat("Battles")),
        wins && threeCrowns !== undefined ? { label: spanish ? "Victorias de 3 coronas" : "Three-crown rate", value: `${((threeCrowns / wins) * 100).toFixed(1)}%`, hint: spanish ? "de las victorias" : "of wins" } : undefined,
        num(spanish ? "Donaciones totales" : "Total donations", stat("Total donations")),
        streak,
        catalogCards.length && player.cardCollectionAvailable !== false ? { label: spanish ? "Cartas encontradas" : "Cards found", value: `${formatNumber(player.cards.length)} / ${formatNumber(catalogCards.length)}`, hint: spanish ? "Cartas propias / catálogo" : "Owned / catalog" } : undefined,
      ].filter((item): item is StatItem => item !== undefined),
    },
    { title: spanish ? "Guerras de clanes" : "Clan Wars", stats: [num(spanish ? "Victorias del día de guerra" : "War day wins", stat("War day wins")), num(spanish ? "Cartas de clan recolectadas" : "Clan cards collected", player.clanCardsCollected)].filter((item): item is StatItem => item !== undefined) },
    { title: spanish ? "Desafíos" : "Challenges", stats: [num(spanish ? "Máximo de victorias" : "Max wins", stat("Challenge max wins")), num(spanish ? "Cartas ganadas" : "Cards won", stat("Challenge cards won"))].filter((item): item is StatItem => item !== undefined) },
    { title: spanish ? "Torneos" : "Tournaments", stats: [num(spanish ? "Batallas de torneo" : "Tournament battles", player.tournamentBattleCount), num(spanish ? "Cartas ganadas en torneos" : "Tournament cards won", stat("Tourney cards won"))].filter((item): item is StatItem => item !== undefined) },
  ];
  // A group of all zeros (never played Clan Wars, say) is noise, not a stat.
  return groups.filter((group, index) => group.stats.length && (index === 0 || group.stats.some((item) => item.value !== "0")));
}

export function StatisticsSection({ player, catalogCards = [] }: { player: Player; catalogCards?: ClashCard[] }) {
  const { formatNumber, locale } = useI18n();
  const groups = statGroups(player, catalogCards, formatNumber, locale);
  return (
    <Card aria-labelledby="profile-statistics">
      <CardHeader title={<span id="profile-statistics">{locale === "es" ? "Estadísticas" : "Statistics"}</span>} />
      <CardBody className="sc-stack">
        {groups.length ? groups.map((group) => (
          <section key={group.title} className="sc-stack" aria-labelledby={`profile-stat-${group.title}`}>
            <h3 id={`profile-stat-${group.title}`} className="cr-label">{group.title}</h3>
            <StatGrid>
              {group.stats.map((item) => <StatCard key={item.label} label={item.label} value={item.value} hint={item.hint} />)}
            </StatGrid>
          </section>
        )) : <p className="sc-muted">{locale === "es" ? "No hay estadísticas disponibles para este perfil." : "No player statistics are available for this profile."}</p>}
        <p className="sc-caption">{locale === "es" ? "Estos valores son los totales que informa el perfil del juego." : "These values are the totals reported by the in-game player profile."}</p>
      </CardBody>
    </Card>
  );
}

export function PerformanceSection({ battles }: { battles: Battle[] }) {
  const performance = analyzePlayerBattles(battles);
  if (!performance.games) return null;
  return (
    <Card aria-labelledby="profile-performance">
      <CardHeader title={<span id="profile-performance">Performance</span>} />
      <CardBody className="sc-stack">
        <StatGrid columns={4}>
          <StatCard label={performance.draws ? "W / L / D record" : "W / L record"} value={performance.draws ? `${performance.wins}–${performance.losses}–${performance.draws}` : `${performance.wins}–${performance.losses}`} />
          <StatCard label="Win rate" value={`${performance.winRate.toFixed(1)}%`} />
          <StatCard label="Three-crown rate" value={`${performance.threeCrownRate.toFixed(1)}%`} hint={`${performance.threeCrownWins} three-crown wins`} />
          <StatCard label="Current / best streak" value={`${performance.currentWinStreak} / ${performance.bestWinStreak}`} />
        </StatGrid>
        <div className="cr-two-up">
          <section className="sc-stack" aria-labelledby="profile-mode-table">
            <h3 id="profile-mode-table" className="cr-label">Win rate by mode</h3>
            <DataTable
              columns={[
                { key: "mode", header: "Mode", role: "entity", cell: (mode) => battleModeLabel(mode.mode) },
                { key: "record", header: "Record", role: "metric", width: "88px", cell: (mode) => `${mode.wins}–${mode.losses}` },
                { key: "rate", header: "Win rate", role: "metric", primary: true, width: "112px", cell: (mode) => <RateBar value={mode.winRate / 100}>{mode.winRate.toFixed(1)}%</RateBar> },
              ]}
              rows={performance.modes}
              getRowKey={(mode) => mode.mode}
              caption="Win rate by mode"
              stickyHeader={false}
            />
          </section>
          <section className="sc-stack" aria-labelledby="profile-recent-form">
            <h3 id="profile-recent-form" className="cr-label">Recent form</h3>
            <ol className="cr-form" aria-label={`Last ${performance.recent.length} battles, newest first`}>
              {performance.recent.map((battle, index) => (
                <li key={`${battle.date}-${battle.opponent}-${index}`} title={`${battle.result} · ${battleModeLabel(battle.mode)}`}>
                  <Badge tone={battle.result === "Win" ? "positive" : battle.result === "Loss" ? "negative" : "neutral"} aria-label={`${battle.result}, ${battleModeLabel(battle.mode)}`}>
                    {battle.result === "Win" ? "W" : battle.result === "Draw" ? "D" : "L"}
                  </Badge>
                </li>
              ))}
            </ol>
            <p className="sc-caption">Newest first · {performance.recent.length} of {performance.games} battles shown</p>
          </section>
        </div>
        <p className="sc-caption">Calculated from the latest {performance.games} recorded battles. Small samples can swing quickly.</p>
      </CardBody>
    </Card>
  );
}

/** This season, last season and the personal best: the only three Path of Legends snapshots Supercell exposes. */
export function SeasonComparison({ player }: { player: Player }) {
  const { formatNumber, locale } = useI18n();
  const seasons = player.pathOfLegends;
  if (!seasons) return null;
  const rows: Array<{ label: string; result?: PathOfLegendsResult }> = [
    { label: locale === "es" ? "Esta temporada" : "This season", result: seasons.current },
    { label: locale === "es" ? "Temporada anterior" : "Last season", result: seasons.last },
    { label: locale === "es" ? "Mejor marca" : "Personal best", result: seasons.best },
  ];
  return (
    <Card aria-labelledby="profile-seasons">
      <CardHeader title={<span id="profile-seasons">{locale === "es" ? "Comparación de temporadas" : "Season comparison"}</span>} />
      <CardBody className="sc-stack">
        <StatGrid columns={3}>
          {rows.map(({ label, result }) => (
            <StatCard
              key={label}
              label={label}
              icon={result ? <img src={publicAsset(leagueImage(result.leagueNumber))} alt="" width={16} height={16} /> : undefined}
              value={result?.trophies !== undefined ? formatNumber(result.trophies) : "—"}
              hint={result?.rank ? `#${formatNumber(result.rank)}` : (locale === "es" ? "Sin clasificación" : "Unranked")}
            />
          ))}
        </StatGrid>
        <p className="sc-caption">Ranked resets each season. A rank appears only when this player has a recorded leaderboard placement.</p>
      </CardBody>
    </Card>
  );
}

export function AccountDetails({ player }: { player: Player }) {
  const details = [
    player.role ? { label: "Clan role", value: player.role } : undefined,
    ...([
      ["Star points", player.starPoints],
      ["Experience points", player.experiencePoints],
      ["Lifetime experience", player.totalExperiencePoints],
      ["Legacy trophy high", player.legacyTrophyRoadHighScore],
      ["Donations received", player.donationsReceived],
    ] as const).map(([label, value]) => {
      const formatted = formatOptionalNumber(value);
      return formatted === undefined ? undefined : { label, value: formatted };
    }),
  ].filter((detail): detail is { label: string; value: string } => detail !== undefined);
  if (!player.favoriteCard && !details.length && !player.supportCardCollection?.length) return null;

  return (
    <Card aria-labelledby="profile-account">
      <CardHeader title={<span id="profile-account">Account details</span>} />
      <CardBody className="sc-stack">
        <div className="cr-account">
          {player.favoriteCard ? (
            <SiteUiLink className="cr-favorite" href={`/cards/${cardSlug(player.favoriteCard.name)}`}>
              <CardImage card={player.favoriteCard} />
              <span className="sc-stack cr-tight">
                <span className="cr-label"><Star aria-hidden="true" /> Favorite card</span>
                <strong>{player.favoriteCard.name}</strong>
                <span className="sc-caption">{player.favoriteCard.rarity} · {player.favoriteCard.elixir || "?"} elixir</span>
              </span>
            </SiteUiLink>
          ) : null}
          {details.length ? (
            <dl className="cr-facts">
              {details.map((detail) => <div key={detail.label}><dt>{detail.label}</dt><dd>{detail.value}</dd></div>)}
            </dl>
          ) : null}
        </div>
        {player.supportCardCollection?.length ? (
          <section className="sc-stack" aria-labelledby="profile-support">
            <h3 id="profile-support" className="cr-label">Support-card collection</h3>
            <p className="sc-caption">Tower Troops defend the Crown Towers without taking one of the deck&rsquo;s eight card slots. Levels show this player&rsquo;s available choices.</p>
            <ul className="cr-chips">
              {player.supportCardCollection.map((card) => (
                <li key={card.id ?? card.name}>
                  <Entity name={card.name} href={`/cards/${cardSlug(card.name)}`} icon={<CardImage card={card} className="cr-fit" />} sub={card.level !== undefined ? `Level ${card.level}` : undefined} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </CardBody>
    </Card>
  );
}

export function DeckRotation({ battles }: { battles: Battle[] }) {
  const decks = analyzePlayerBattles(battles).decks;
  if (!decks.length) return null;
  return (
    <section className="sc-stack" aria-labelledby="profile-rotation">
      <SectionHeader id="profile-rotation" title="Recent deck rotation" />
      <DataTable
        columns={[
          { key: "rank", header: "#", role: "rank", cell: (_deck, index) => <span className="sc-num">{index + 1}</span> },
          { key: "deck", header: "Deck", role: "entity", width: "36%", cell: (deck, index) => <DeckStrip cards={deck.cards} size="sm" label={`Cards in deck ${index + 1}`} /> },
          { key: "win", header: "Win rate", role: "metric", primary: true, width: "112px", cell: (deck) => <RateBar value={deck.winRate / 100}>{deck.winRate.toFixed(1)}%</RateBar> },
          { key: "record", header: "Record", role: "metric", width: "80px", cell: (deck) => `${deck.wins}–${deck.uses - deck.wins}` },
          { key: "crowns", header: "Avg crowns", role: "metric", width: "96px", cell: (deck) => deck.averageCrowns.toFixed(2) },
          { key: "usage", header: "Usage", role: "metric", width: "80px", cell: (deck) => `${Math.round((deck.uses / battles.length) * 100)}%` },
          { key: "modes", header: "Modes", role: "text", cell: (deck) => deck.modes.map(battleModeLabel).join(", ") },
        ]}
        rows={decks}
        getRowKey={(deck) => deck.key}
        caption="Recent deck rotation"
        stickyHeader={false}
      />
      <p className="sc-caption">Each lineup groups battles played with the same eight-card deck. Sorted by usage across the last {battles.length} battles; Evolution and Hero slots are treated as distinct lineups.</p>
    </section>
  );
}

function humanizeBadgeName(name: string) {
  return name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Za-z])(\d)/g, "$1 $2").replace(/(\d)([A-Za-z])/g, "$1 $2").replace(/\s+/g, " ").trim();
}

function BadgeItem({ badge }: { badge: PlayerBadge }) {
  const level = optionalNumber(badge.level);
  const maxLevel = optionalNumber(badge.maxLevel);
  const progress = formatOptionalNumber(badge.progress);
  return (
    <li className="cr-badge-item">
      {badge.image ? <FallbackImage sources={[badge.image, "/images/icons/crown-gold.png"]} alt="" width={40} height={40} /> : <span className="cr-badge-item__blank" aria-hidden="true" />}
      <span className="sc-stack cr-tight">
        <strong>{humanizeBadgeName(badge.name)}</strong>
        <span className="sc-caption sc-num">
          {level !== undefined ? `Level ${level}${maxLevel !== undefined ? ` of ${maxLevel}` : ""}` : null}
          {progress !== undefined ? `${level !== undefined ? " · " : ""}${progress} progress` : null}
        </span>
      </span>
    </li>
  );
}

export function BadgeCabinet({ badges = [] }: { badges?: PlayerBadge[] }) {
  if (!badges.length) return null;
  const featured = badges.slice(0, 8);
  const remaining = badges.slice(featured.length);
  return (
    <Card aria-labelledby="profile-badges">
      <CardHeader title={<span id="profile-badges">Badge cabinet</span>} action={<span className="sc-caption sc-num">{badges.length}</span>} />
      <CardBody className="sc-stack">
        <ul className="cr-badges">{featured.map((badge, index) => <BadgeItem key={`${badge.name}-${index}`} badge={badge} />)}</ul>
        {remaining.length ? (
          <details className="cr-note">
            <summary>View {remaining.length} more badges</summary>
            <ul className="cr-badges">{remaining.map((badge, index) => <BadgeItem key={`${badge.name}-${index}`} badge={badge} />)}</ul>
          </details>
        ) : null}
      </CardBody>
    </Card>
  );
}

export function Achievements({ achievements = [] }: { achievements?: PlayerAchievement[] }) {
  if (!achievements.length) return null;
  return (
    <Card aria-labelledby="profile-achievements" flush>
      <CardHeader title={<span id="profile-achievements">Achievements</span>} action={<span className="sc-caption sc-num">{achievements.length}</span>} />
      <DataTable
        columns={[
          { key: "name", header: "Achievement", role: "entity", cell: (item) => <Entity name={item.name} sub={item.info} /> },
          { key: "stars", header: "Stars", role: "metric", width: "72px", cell: (item) => optionalNumber(item.stars) ?? "—" },
          {
            key: "progress",
            header: "Progress",
            role: "metric",
            primary: true,
            width: "160px",
            cell: (item) => {
              const value = optionalNumber(item.value);
              const target = optionalNumber(item.target);
              if (value !== undefined && target !== undefined && target > 0) {
                return <RateBar kind="usage" value={Math.min(1, value / target)}>{value.toLocaleString()} / {target.toLocaleString()}</RateBar>;
              }
              return value !== undefined ? value.toLocaleString() : "—";
            },
          },
        ]}
        rows={achievements}
        getRowKey={(item, index) => `${item.name}-${index}`}
        caption="Achievements"
        stickyHeader={false}
      />
    </Card>
  );
}

export function SectionCard({ id, title, action, children }: { id: string; title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <Card aria-labelledby={id}>
      <CardHeader title={<span id={id}>{title}</span>} action={action} />
      <CardBody className="sc-stack">{children}</CardBody>
    </Card>
  );
}
