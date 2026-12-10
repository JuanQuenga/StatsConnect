import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAction } from "convex/react";
import { Search } from "lucide-react";
import {
  Button,
  DataTable,
  EmptyState,
  Entity,
  FilterBar,
  Input,
  Notice,
  ProfilePage,
  RateBar,
  RankCell,
  SectionHeader,
  Select,
  SkeletonText,
} from "@statsconnect/site-ui";
import { PageError, PageLoading, PageSetup } from "@/components/network/PageStates";
import { ClanBadgeIcon } from "./ClanBadgeIcon";
import { badgeImage } from "@/lib/clash/assets";
import { formatApiDate } from "@/lib/clash/format";
import type { ApiCurrentRiverRace, ApiRiverRaceClan, ApiRiverRaceLog, ApiRiverRaceLogEntry, ApiRiverRaceParticipant } from "@/lib/clash/types";
import { clanManagementDashboardQuery } from "@/lib/clanManagement";
import { clanWarAction, errorMessage, isConvexConfigured } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import { useI18n } from "@/lib/i18n";
import { useRouter } from "@/lib/router";
import { useConvexOneShot } from "@/lib/useConvexOneShot";
import { cleanClanTag } from "./clanHeader";
import { ClanSubPage, SubPageTitle } from "./ClanSubPage";

/** Each clan gets four war-day decks per member per day. */
const DECKS_PER_MEMBER_PER_DAY = 4;

export default function ClanWarPage() {
  const router = useRouter();
  const tag = typeof router.query.tag === "string" ? router.query.tag : "";
  const { t } = useI18n();
  if (!router.isReady) return <PageLoading label={t("clan.warLoadingLabel")} />;
  if (!isConvexConfigured) return <PageSetup feature="clan wars" />;
  return <ClanWar tag={tag} />;
}

function ClanWar({ tag }: { tag: string }) {
  const { t } = useI18n();
  const getClanWar = useAction(clanWarAction);
  const query = useQuery({
    queryKey: ["clan-war", tag],
    queryFn: async () => getClanWar({ tag }),
    placeholderData: (previous) => previous,
    retry: false,
  });

  useDocumentHead({ title: `Clan War #${tag} | StatsConnect · Clash Royale statistics` });

  if (query.isLoading) return <PageLoading label={t("clan.warLoadingLabel")} />;
  if (query.error) return <PageError message={errorMessage(query.error)} action={<Button href={`/clans/${cleanClanTag(tag)}`} size="sm">{t("clan.backToClan")}</Button>} />;

  const current = query.data?.currentRace.data ?? null;
  const log = query.data?.raceLog.data ?? null;

  return (
    <ClanSubPage tag={tag} active="war" fallbackName={current?.clan?.name}>
      <SubPageTitle title="River Race" caption={current ? describePeriod(current) : undefined} />
      {!current && !log ? <EmptyState title={t("clan.noRaceHistory")} /> : null}
      {current ? <RaceStandings race={current} /> : null}
      {current?.clan ? <Participation clan={current.clan} periodIndex={current.periodIndex} /> : null}
      <ClanWarInsights tag={tag} />
      {log ? <RaceLog log={log} /> : null}
    </ClanSubPage>
  );
}

function RaceStandings({ race }: { race: ApiCurrentRiverRace }) {
  const { t } = useI18n();
  const clans = [...(race.clans ?? [])].sort((a, b) => (b.fame ?? 0) - (a.fame ?? 0));
  const ownTag = race.clan?.tag;
  return (
    <section className="sc-stack" aria-labelledby="war-standings">
      <SectionHeader id="war-standings" title="Current Race" />
      <DataTable
        className="cr-war-standings"
        columns={[
          { key: "rank", header: "#", role: "rank", cell: (_clan, index) => <RankCell rank={index + 1} /> },
          {
            key: "clan",
            header: t("clan.clan"),
            role: "entity",
            cell: (clan) => (
              <Entity
                name={clan.tag === ownTag ? <strong>{clan.name ?? t("clan.unknownClan")}</strong> : clan.name ?? t("clan.unknownClan")}
                href={clan.tag ? `/clans/${cleanClanTag(clan.tag)}` : undefined}
                icon={<ClanBadgeIcon src={badgeImage(clan.badgeId, clan.badgeUrls)} />}
                sub={clan.tag === ownTag ? t("clan.thisClan") : clan.tag}
              />
            ),
          },
          { key: "fame", header: "Fame", role: "metric", primary: true, width: "104px", cell: (clan) => (clan.fame ?? 0).toLocaleString() },
          { key: "repair", header: "Repair", role: "metric", width: "96px", cell: (clan) => (clan.repairPoints ?? 0).toLocaleString() },
          { key: "finished", header: "Finished", role: "text", width: "168px", cell: (clan) => clan.finishTime ? formatApiDate(clan.finishTime) : <span className="sc-muted">—</span> },
        ]}
        rows={clans}
        getRowKey={(clan, index) => clan.tag ?? String(index)}
        caption="Current Race"
        stickyHeader={false}
        empty={<EmptyState compact title={t("clan.noStandings")} />}
      />
      <p className="sc-caption">Fame is the score earned from war-day battles this week.</p>
    </section>
  );
}

type DeckFilter = "all" | "left" | "none";

/**
 * Per-member contribution for the current race. This is the view clan leaders
 * actually want: who is pulling weight and who has decks left today.
 */
function Participation({ clan, periodIndex }: { clan: ApiRiverRaceClan; periodIndex?: number }) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<DeckFilter>("all");
  const [search, setSearch] = useState("");
  const participants = useMemo(() => [...(clan.participants ?? [])].sort((a, b) => (b.fame ?? 0) - (a.fame ?? 0)), [clan.participants]);
  const active = participants.filter((member) => (member.decksUsed ?? 0) > 0);
  const totalFame = participants.reduce((sum, member) => sum + (member.fame ?? 0), 0);
  const needle = search.trim().toLocaleLowerCase();
  const visible = participants.filter((member) => {
    const today = member.decksUsedToday ?? 0;
    if (filter === "left" && today >= DECKS_PER_MEMBER_PER_DAY) return false;
    if (filter === "none" && today > 0) return false;
    return !needle || member.name?.toLocaleLowerCase().includes(needle) || member.tag?.toLocaleLowerCase().includes(needle);
  });

  return (
    <section className="sc-stack" aria-labelledby="war-participation">
      <SectionHeader
        id="war-participation"
        title="Member Participation"
        action={<span className="sc-caption sc-num">{active.length}/{participants.length} took part · {totalFame.toLocaleString()} fame</span>}
      />
      {participants.length ? (
        <FilterBar
          label={t("clan.participationFilters")}
          filters={(
            <Select<DeckFilter>
              size="sm"
              label={t("clan.today")}
              value={filter}
              onValueChange={setFilter}
              options={[
                { value: "all", label: t("clan.allMembers") },
                { value: "left", label: t("clan.decksLeft") },
                { value: "none", label: t("clan.notStarted") },
              ]}
            />
          )}
          search={(
            <Input size="sm" type="search" icon={<Search />} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("clan.searchMembers")} aria-label={t("clan.searchMembers")} />
          )}
        />
      ) : null}
      <DataTable<ApiRiverRaceParticipant>
        columns={[
          {
            key: "member",
            header: t("clan.member"),
            role: "entity",
            cell: (member) => <Entity name={member.name ?? "Unknown"} href={member.tag ? `/players/${cleanClanTag(member.tag)}` : undefined} sub={member.tag} />,
          },
          { key: "fame", header: "Fame", role: "metric", width: "104px", sortValue: (member) => member.fame ?? 0, cell: (member) => (member.fame ?? 0).toLocaleString() },
          { key: "repair", header: "Repair", role: "metric", width: "112px", sortValue: (member) => member.repairPoints ?? 0, cell: (member) => (member.repairPoints ?? 0).toLocaleString() },
          { key: "decks", header: "Decks used", role: "metric", width: "136px", sortValue: (member) => member.decksUsed ?? 0, cell: (member) => member.decksUsed ?? 0 },
          {
            key: "today",
            header: "Today",
            role: "metric",
            primary: true,
            width: "120px",
            sortValue: (member) => member.decksUsedToday ?? 0,
            cell: (member) => {
              const used = member.decksUsedToday ?? 0;
              return <RateBar kind="usage" value={used / DECKS_PER_MEMBER_PER_DAY}>{used}/{DECKS_PER_MEMBER_PER_DAY}</RateBar>;
            },
          },
          { key: "boats", header: "Boat attacks", role: "metric", width: "160px", sortValue: (member) => member.boatAttacks ?? 0, cell: (member) => member.boatAttacks ?? 0 },
        ]}
        rows={visible}
        getRowKey={(member, index) => member.tag ?? member.name ?? String(index)}
        caption="Member Participation"
        stickyHeader={false}
        empty={<EmptyState compact title={participants.length ? t("clan.noMembersMatch") : t("clan.noParticipants")} />}
        expandLabel={(member) => `${t("clan.details")}: ${member.name ?? ""}`}
      />
      {typeof periodIndex === "number" ? <p className="sc-caption">Totals are for the current race week. Each member gets {DECKS_PER_MEMBER_PER_DAY} decks per war day.</p> : null}
    </section>
  );
}

function ClanWarInsights({ tag }: { tag: string }) {
  const { t } = useI18n();
  const clean = cleanClanTag(tag);
  const dashboard = useConvexOneShot(clanManagementDashboardQuery, { tag: clean }, { staleTime: 30_000 });

  if (dashboard === undefined) {
    return (
      <section className="sc-stack" aria-busy="true">
        <p className="sc-muted" role="status">Loading observed River Race history…</p>
        <SkeletonText lines={3} />
      </section>
    );
  }
  if (dashboard === null || !dashboard.weeks.length) {
    return (
      <Notice
        tone="info"
        title="No weekly contribution baseline yet"
        action={<Button size="sm" variant="primary" href={`/clans/${clean}/manage`}>Open leader workspace</Button>}
      >
        Open the leader workspace to begin bounded roster and River Race observations for this clan.
      </Notice>
    );
  }

  const contributors = dashboard.members
    .filter((member) => member.warWeeksObserved > 0)
    .sort((a, b) => (b.participationConsistency ?? -1) - (a.participationConsistency ?? -1))
    .slice(0, 10);

  return (
    <section className="sc-stack" aria-labelledby="observed-war-title">
      <SectionHeader id="observed-war-title" title="Participation consistency" action={<Button size="sm" variant="ghost" href={`/clans/${clean}/manage`}>Full leader workspace</Button>} />
      <p className="sc-caption">Completed weeks only. A member counts as participating when at least one deck was used.</p>
      {!contributors.length ? (
        <EmptyState compact title="Completed weekly participant rows have not been observed yet." />
      ) : (
        <DataTable
          columns={[
            { key: "member", header: t("clan.member"), role: "entity", cell: (member) => <Entity name={member.name} href={`/players/${member.tag}`} sub={`#${member.tag}`} /> },
            {
              key: "consistency",
              header: t("clan.consistency"),
              role: "metric",
              primary: true,
              width: "140px",
              cell: (member) => <RateBar kind="usage" value={member.participationConsistency ?? 0}>{Math.round((member.participationConsistency ?? 0) * 100)}%</RateBar>,
            },
            { key: "weeks", header: t("clan.weeks"), role: "metric", width: "96px", cell: (member) => `${member.warWeeksParticipated}/${member.warWeeksObserved}` },
            {
              key: "trend",
              header: t("clan.trend"),
              role: "metric",
              width: "96px",
              cell: (member) => member.fameTrend === null
                ? <span className="sc-muted">—</span>
                : <span className={`cr-delta cr-delta--${member.fameTrend > 0 ? "up" : member.fameTrend < 0 ? "down" : "flat"}`}>{member.fameTrend > 0 ? `+${member.fameTrend}` : member.fameTrend}</span>,
            },
          ]}
          rows={contributors}
          getRowKey={(member) => member.tag}
          caption="Participation consistency"
          stickyHeader={false}
        />
      )}
      <p className="sc-caption">Only weeks and participants exposed by the official API during the 12-week retention window are included. Weeks are completed observed weeks; the trend is the recent fame trend.</p>
    </section>
  );
}

function RaceLog({ log }: { log: ApiRiverRaceLog }) {
  const { t } = useI18n();
  const entries = log.items ?? [];
  return (
    <section className="sc-stack" aria-labelledby="war-log">
      <SectionHeader id="war-log" title="Past Races" />
      <DataTable
        columns={[
          { key: "season", header: "Season", role: "text", width: "88px", cell: (entry) => <span className="sc-num">{entry.seasonId ?? "—"}</span> },
          { key: "week", header: "Week", role: "metric", width: "72px", cell: (entry) => typeof entry.sectionIndex === "number" ? entry.sectionIndex + 1 : "—" },
          { key: "date", header: "Date", role: "text", cell: (entry) => entry.createdDate ? formatApiDate(entry.createdDate) : "—" },
          { key: "placement", header: "Placement", role: "metric", primary: true, width: "104px", cell: (entry) => { const rank = standingOf(entry)?.rank; return rank ? `#${rank}` : "—"; } },
          {
            key: "change",
            header: "Trophy change",
            role: "metric",
            width: "128px",
            cell: (entry) => {
              const change = standingOf(entry)?.trophyChange ?? 0;
              return <span className={`cr-delta cr-delta--${change > 0 ? "up" : change < 0 ? "down" : "flat"}`}>{change > 0 ? `+${change}` : change}</span>;
            },
          },
        ]}
        rows={entries}
        getRowKey={(entry, index) => `${entry.seasonId}-${entry.sectionIndex}-${index}`}
        caption="Past Races"
        stickyHeader={false}
        empty={<EmptyState compact title={t("clan.noPastRaces")} />}
      />
      <p className="sc-caption">Placement is this clan&rsquo;s finishing position in each completed river race.</p>
    </section>
  );
}

function standingOf(entry: ApiRiverRaceLogEntry) {
  return entry.standings?.find((item) => item.clan?.participants !== undefined) ?? entry.standings?.[0];
}

function describePeriod(race: ApiCurrentRiverRace) {
  const type = race.periodType?.replace(/([a-z])([A-Z])/g, "$1 $2") ?? race.state ?? "In progress";
  const day = typeof race.periodIndex === "number" ? ` · day ${(race.periodIndex % 7) + 1}` : "";
  return `${type}${day}`;
}
