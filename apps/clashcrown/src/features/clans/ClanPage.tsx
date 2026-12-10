import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { AdSenseUnit } from "@statsconnect/monetization";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  FilterBar,
  Input,
  DataTable,
  Entity,
  ProfilePage,
  RankCell,
  RateBar,
  SectionHeader,
  Select,
  type DataTableColumn,
} from "@statsconnect/site-ui";
import { PageError, PageLoading, PageSetup } from "@/components/network/PageStates";
import { RefreshProfileButton } from "@/components/network/ProfileActions";
import { usePersonalization } from "@/components/personalization/PersonalizationProvider";
import { relativeTime } from "@/lib/clash/format";
import type { Clan, ClanMember } from "@/lib/clash/domain";
import { useClanAcquisition } from "@/lib/clash/profileAcquisition";
import { isConvexConfigured } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import { useI18n } from "@/lib/i18n";
import { clan as mockClan } from "@/lib/mock-data";
import { useRouter } from "@/lib/router";
import { cleanClanTag, SaveClanButton, ShareClanButton, useClanHeader } from "./clanHeader";

export default function ClanPage() {
  const router = useRouter();
  const tag = typeof router.query.tag === "string" ? router.query.tag : "";
  const { t } = useI18n();
  if (!router.isReady) return <PageLoading label={t("clan.loadingLabel")} />;
  if (tag.toUpperCase() === "CCDEMO") return <ClanDashboard clan={mockClan} routeTag="CCDEMO" isDemo />;
  if (!isConvexConfigured) return <PageSetup feature="clan profiles" />;
  return <LiveClan tag={tag} />;
}

function LiveClan({ tag }: { tag: string }) {
  const { t } = useI18n();
  const clan = useClanAcquisition(tag);
  if (clan.isLoading) return <PageLoading label={t("clan.loadingLabel")} />;
  if (clan.errorMessage) return <PageError message={clan.errorMessage} action={<Button href="/clans/search" size="sm">{t("clan.findAnother")}</Button>} />;
  if (!clan.data) return <PageError message={t("clan.noData")} action={<Button href="/clans/search" size="sm">{t("clan.findAnother")}</Button>} />;
  return <ClanDashboard clan={clan.data} routeTag={tag} isRefreshing={clan.isRefreshing} onRefresh={clan.refresh} />;
}

function ClanDashboard({ clan, routeTag, isRefreshing = false, onRefresh, isDemo = false }: {
  clan: Clan;
  routeTag: string;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  isDemo?: boolean;
}) {
  const personalization = usePersonalization();
  const header = useClanHeader(clan, "overview", { routeTag, isDemo });

  useDocumentHead({ title: `${clan.name} | StatsConnect · Clash Royale statistics` });

  useEffect(() => {
    if (!clan.tag) return;
    void personalization.remember({ kind: "clans", tag: clan.tag, name: clan.name }).catch(() => undefined);
    void personalization.observe({ kind: "clans", tag: clan.tag, name: clan.name, warTrophies: clan.warTrophies }).catch(() => undefined);
  }, [clan.tag, clan.name, clan.warTrophies]);

  return (
    <ProfilePage
      header={{
        ...header,
        trackAction: <SaveClanButton clan={clan} />,
        refreshAction: onRefresh ? <RefreshProfileButton onRefresh={onRefresh} refreshing={isRefreshing} /> : undefined,
        shareAction: <ShareClanButton clan={clan} />,
      }}
      aside={(
        <>
          <ClanAbout clan={clan} isDemo={isDemo} />
          <ClanPulse clan={clan} />
        </>
      )}
    >
      <MemberRoster clan={clan} />
      <AdSenseUnit
        clientId={import.meta.env.VITE_ADSENSE_CLIENT_ID}
        slotId={import.meta.env.VITE_ADSENSE_CLASH_HOME_SLOT}
        serveAds={import.meta.env.PROD}
        className="cr-ad"
      />
    </ProfilePage>
  );
}

type RosterRow = ClanMember & { position: number };

function MemberRoster({ clan }: { clan: Clan }) {
  const { formatNumber, locale, t } = useI18n();
  const [role, setRole] = useState("all");
  const [search, setSearch] = useState("");
  const needle = useDeferredValue(search.trim().toLocaleLowerCase());
  const rows = useMemo<RosterRow[]>(() => clan.members.map((member, index) => ({ ...member, position: member.rank ?? index + 1 })), [clan.members]);
  const roles = useMemo(() => [...new Set(clan.members.map((member) => member.role))].sort(), [clan.members]);
  const visible = rows.filter((member) => (role === "all" || member.role === role)
    && (!needle || member.name.toLocaleLowerCase().includes(needle) || member.tag?.toLocaleLowerCase().includes(needle)));

  // Not "Level": /clans returns expLevel: 0 for every member, so the column
  // was fifty identical zeroes. lastSeen is populated and is the field a
  // leader actually reads down the roster.
  const columns = useMemo<DataTableColumn<RosterRow>[]>(() => [
    { key: "rank", header: "#", role: "rank", sortValue: (member) => member.position, defaultDirection: "ascending", cell: (member) => <RankCell rank={member.position} /> },
    { key: "member", header: t("clan.member"), role: "entity", cell: (member) => <Entity name={member.name} href={member.tag ? `/players/${cleanClanTag(member.tag)}` : undefined} sub={member.role} /> },
    { key: "trophies", header: t("profile.trophies"), role: "metric", primary: true, width: "120px", sortValue: (member) => member.trophies, cell: (member) => formatNumber(member.trophies) },
    { key: "donations", header: t("clan.donations"), role: "metric", width: "132px", sortValue: (member) => member.donations, cell: (member) => formatNumber(member.donations) },
    { key: "received", header: t("clan.received"), role: "metric", width: "124px", sortValue: (member) => member.donationsReceived ?? null, cell: (member) => member.donationsReceived === undefined ? <span className="sc-muted">—</span> : formatNumber(member.donationsReceived) },
    { key: "movement", header: t("clan.movement"), role: "metric", width: "128px", sortValue: (member) => (member.previousRank ? member.previousRank - member.position : null), cell: (member) => <RankMovement rank={member.position} previousRank={member.previousRank} /> },
    { key: "lastSeen", header: t("clan.lastSeen"), role: "text", width: "112px", cell: (member) => <span className="sc-muted">{relativeTime(member.lastSeen, locale)}</span> },
  ], [formatNumber, locale, t]);

  return (
    <section className="sc-stack" aria-labelledby="clan-members">
      <SectionHeader id="clan-members" title={t("clan.members")} action={<span className="sc-caption sc-num">{visible.length === rows.length ? `${formatNumber(rows.length)} / 50` : `${formatNumber(visible.length)} ${t("clan.of")} ${formatNumber(rows.length)}`}</span>} />
      <FilterBar
        label={t("clan.rosterFilters")}
        filters={(
          <Select
            size="sm"
            label={t("clan.role")}
            value={role}
            onValueChange={setRole}
            options={[{ value: "all", label: t("clan.allRoles") }, ...roles.map((item) => ({ value: item, label: item }))]}
          />
        )}
        search={(
          <Input
            size="sm"
            type="search"
            icon={<Search />}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("clan.searchMembers")}
            aria-label={t("clan.searchMembers")}
          />
        )}
      />
      <DataTable
        rows={visible}
        columns={columns}
        getRowKey={(member) => member.tag ?? member.name}
        getRowRank={(member) => member.position}
        caption={t("clan.members")}
        stickyHeader={false}
        empty={<EmptyState compact title={t("clan.noMembersMatch")} />}
        expandLabel={(member) => `${t("clan.details")}: ${member.name}`}
      />
      <p className="sc-caption">{t("clan.rosterNote").replace("{count}", formatNumber(rows.length))}</p>
    </section>
  );
}

function RankMovement({ rank, previousRank }: { rank: number; previousRank?: number }) {
  if (!previousRank) return <span className="sc-muted">—</span>;
  const change = previousRank - rank;
  if (change === 0) return <span className="cr-delta cr-delta--flat">±0</span>;
  return <span className={`cr-delta cr-delta--${change > 0 ? "up" : "down"}`}>{change > 0 ? `+${change}` : change}</span>;
}

function ClanAbout({ clan, isDemo }: { clan: Clan; isDemo: boolean }) {
  const { t } = useI18n();
  const tag = cleanClanTag(clan.tag);
  return (
    <Card aria-labelledby="clan-about">
      <CardHeader title={<span id="clan-about">{t("clan.about")}</span>} />
      <CardBody className="sc-stack">
        {clan.description ? <p className="cr-clan-description">{clan.description}</p> : <p className="sc-muted">{t("clan.noDescription")}</p>}
        <dl className="cr-facts">
          {clan.warLeague ? <div><dt>{t("clan.warLeague")}</dt><dd>{clan.warLeague}</dd></div> : null}
          {clan.location ? <div><dt>{t("clan.location")}</dt><dd>{clan.location}</dd></div> : null}
          <div><dt>{t("search.tag")}</dt><dd className="sc-num">#{tag}</dd></div>
        </dl>
        <div className="cr-row-actions cr-row-actions--start">
          <Button size="sm" href={`/clans/${tag}/war`}>{t("clan.war")}</Button>
          {!isDemo && clan.fetchedAt ? <Button size="sm" variant="ghost" href={`/clans/${tag}/manage`}>{t("clan.leaderWorkspace")}</Button> : null}
        </div>
      </CardBody>
    </Card>
  );
}

/** Roster fill, weekly donations and war trophies against their usual ceilings. */
function ClanPulse({ clan }: { clan: Clan }) {
  const { formatNumber, t } = useI18n();
  const rows = [
    { label: t("clan.membersStat"), value: Math.min(1, clan.members.length / 50), text: `${formatNumber(clan.members.length)} / 50` },
    { label: t("clan.donationsWeek"), value: Math.min(1, clan.donations / 40_000), text: formatNumber(clan.donations) },
    { label: t("clan.warTrophies"), value: Math.min(1, clan.warTrophies / 5000), text: formatNumber(clan.warTrophies) },
  ];
  return (
    <Card aria-labelledby="clan-pulse">
      <CardHeader title={<span id="clan-pulse">{t("clan.pulse")}</span>} />
      <CardBody className="sc-stack">
        <dl className="cr-pulse-bars">
          {rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd><RateBar kind="usage" value={row.value}>{row.text}</RateBar></dd>
            </div>
          ))}
        </dl>
        <p className="sc-caption">{t("clan.pulseNote")}</p>
      </CardBody>
    </Card>
  );
}
