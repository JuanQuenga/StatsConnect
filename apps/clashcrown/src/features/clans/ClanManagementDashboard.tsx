import { ArrowDown, ArrowUp, CalendarClock, RefreshCcw, Search, ShieldAlert, Sparkles, Users } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  EmptyState,
  Entity,
  FilterBar,
  Input,
  Notice,
  RateBar,
  SectionHeader,
  Select,
  StatCard,
  StatGrid,
  type BadgeTone,
} from "@statsconnect/site-ui";
import type { ClanAttention, ClanEventKind, ClanManagementDashboard as DashboardData, ClanManagementMember } from "@/lib/clanManagement";
import { ClanNotifications } from "./ClanNotifications";
import { SubPageTitle } from "./ClanSubPage";

type SortKey = "attention" | "trophies" | "donations" | "inactivity" | "consistency" | "fameTrend";
type SignalFilter = "all" | "recognition" | "checkIn" | "none";

const sortLabels: Record<SortKey, string> = {
  attention: "Attention signals",
  trophies: "Trophies",
  donations: "Donation change",
  inactivity: "Inactivity",
  consistency: "War consistency",
  fameTrend: "War fame trend",
};

function attentionRank(attention: ClanAttention): number {
  if (attention === "checkIn") return 2;
  if (attention === "recognition") return 1;
  return 0;
}

function sortValue(member: ClanManagementMember, key: SortKey): number {
  if (key === "attention") return attentionRank(member.attention);
  if (key === "trophies") return member.trophies;
  if (key === "donations") return member.donationChange;
  if (key === "inactivity") return member.inactivityDays ?? -1;
  if (key === "consistency") return member.participationConsistency ?? -1;
  return member.fameTrend ?? Number.NEGATIVE_INFINITY;
}

function formatDate(value: number | null): string {
  if (value === null) return "Not observed yet";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(value);
}

function formatPercent(value: number | null): string {
  return value === null ? "Not enough data" : `${Math.round(value * 100)}%`;
}

function signed(value: number | null): string {
  if (value === null) return "—";
  return value > 0 ? `+${value.toLocaleString()}` : value.toLocaleString();
}

/** Observation status and the manual check, in the page's side column. */
export function ObservationCard({ data, observing, onObserve }: { data: DashboardData; observing: boolean; onObserve: () => void }) {
  return (
    <Card aria-labelledby="management-observations">
      <CardHeader title={<span id="management-observations">Observations</span>} action={<CalendarClock aria-hidden="true" className="cr-icon-muted" />} />
      <CardBody className="sc-stack">
        <dl className="cr-facts">
          <div><dt>Observations</dt><dd>{data.clan.observationCount.toLocaleString()}</dd></div>
          <div><dt>Latest</dt><dd>{formatDate(data.clan.lastObservedAt)}</dd></div>
          <div><dt>Next scheduled check</dt><dd>{formatDate(data.clan.nextObservationAt)}</dd></div>
        </dl>
        <Button variant="primary" onClick={onObserve} disabled={observing} aria-busy={observing} icon={<RefreshCcw className={observing ? "cr-spin" : undefined} aria-hidden="true" />}>
          {observing ? "Checking…" : "Check for an observation"}
        </Button>
        <p className="sc-caption">At most once every 6 hours per clan. History is retained for 12 weeks.</p>
      </CardBody>
    </Card>
  );
}

export function ClanManagementDashboard({ data, observationCard }: { data: DashboardData; observationCard: ReactNode }) {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("all");
  const [signal, setSignal] = useState<SignalFilter>("all");
  const [sort, setSort] = useState<SortKey>("attention");
  const [descending, setDescending] = useState(true);

  const roles = useMemo(() => [...new Set(data.members.map((member) => member.role))].sort(), [data.members]);
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return data.members
      .filter((member) => !needle || member.name.toLowerCase().includes(needle) || member.tag.toLowerCase().includes(needle))
      .filter((member) => role === "all" || member.role === role)
      .filter((member) => signal === "all" || (signal === "none" ? member.attention === null : member.attention === signal))
      .sort((left, right) => {
        const difference = sortValue(right, sort) - sortValue(left, sort);
        return (descending ? difference : -difference) || left.name.localeCompare(right.name);
      });
  }, [data.members, descending, role, search, signal, sort]);

  const recognitionCount = data.members.filter((member) => member.attention === "recognition").length;
  const checkInCount = data.members.filter((member) => member.attention === "checkIn").length;
  const activeRecently = data.members.filter((member) => member.inactivityDays !== null && member.inactivityDays < 3).length;
  const clanName = data.clan.name ?? `#${data.clan.tag}`;

  return (
    <>
      <SubPageTitle
        title={`${clanName} management`}
        caption="Decisions stay with your clan. Signals below only explain changes observed by StatsConnect; they are not official Supercell recommendations and cannot see chat, conduct, or leadership context."
      />

      {data.clan.lastError ? (
        <Notice tone="warning" title="The latest scheduled check failed.">
          {data.clan.lastError} Existing observations remain available.
        </Notice>
      ) : null}

      <section aria-label="Observed clan summary">
        <StatGrid columns={4}>
          <StatCard icon={<Users />} label="Current roster" value={data.members.length.toLocaleString()} hint="From the latest successful observation" />
          <StatCard icon={<Sparkles />} label="Promotion attention" value={recognitionCount.toLocaleString()} hint="Observed consistency and donation context" />
          <StatCard icon={<ShieldAlert />} label="Demotion attention" value={checkInCount.toLocaleString()} hint="Inactivity or low observed war participation" />
          <StatCard icon={<CalendarClock />} label="Seen in last 3 days" value={activeRecently.toLocaleString()} hint="Based only on API last-seen timestamps" />
        </StatGrid>
      </section>

      <div className="cr-two-up">
        {observationCard}
        <ClanNotifications tag={data.clan.tag} name={clanName} events={data.events} />
      </div>

      <section className="sc-stack" aria-labelledby="roster-title">
        <SectionHeader id="roster-title" title="Roster attention" action={<span className="sc-caption sc-num" aria-live="polite">{filtered.length} of {data.members.length} members</span>} />
        <p className="sc-caption">Donation and trophy changes cover the interval between the two latest successful observations, not a guaranteed full week.</p>
        <FilterBar
          label="Roster filters"
          filters={(
            <>
              <Select size="sm" label="Role" value={role} onValueChange={setRole} options={[{ value: "all", label: "All roles" }, ...roles.map((item) => ({ value: item, label: item }))]} />
              <Select<SignalFilter>
                size="sm"
                label="Signal"
                value={signal}
                onValueChange={setSignal}
                options={[
                  { value: "all", label: "All signals" },
                  { value: "recognition", label: "Promotion attention" },
                  { value: "checkIn", label: "Demotion attention" },
                  { value: "none", label: "No signal" },
                ]}
              />
              <Select<SortKey> size="sm" label="Sort by" value={sort} onValueChange={setSort} options={(Object.keys(sortLabels) as SortKey[]).map((key) => ({ value: key, label: sortLabels[key] }))} />
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setDescending((value) => !value)}
                aria-label={`Sort ${descending ? "ascending" : "descending"}`}
                icon={descending ? <ArrowDown aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
              >
                {descending ? "High first" : "Low first"}
              </Button>
            </>
          )}
          search={<Input size="sm" type="search" icon={<Search />} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or tag" aria-label="Search roster" />}
        />

        {!data.members.length ? (
          <EmptyState compact title="No roster was returned in the latest successful observation." />
        ) : (
          <DataTable
            className="cr-management-table"
            columns={[
              { key: "member", header: "Member", role: "entity", width: "22%", cell: (member) => <Entity name={member.name} href={`/players/${member.tag}`} sub={`#${member.tag} · ${member.role}`} /> },
              {
                key: "attention",
                header: "Attention",
                role: "metric",
                primary: true,
                align: "start",
                width: "176px",
                cell: (member) => <AttentionCell member={member} />,
              },
              { key: "lastSeen", header: "Last seen", role: "metric", width: "96px", cell: (member) => member.inactivityDays === null ? <span className="sc-muted">Unavailable</span> : member.inactivityDays === 0 ? "Today" : `${member.inactivityDays}d ago` },
              { key: "trophies", header: "Trophies", role: "metric", width: "112px", cell: (member) => <Stacked value={member.trophies.toLocaleString()} note={<Delta value={member.trophyChange} />} /> },
              { key: "donations", header: "Donations Δ", role: "metric", width: "120px", cell: (member) => <Stacked value={signed(member.donationChange)} note={`${member.donations.toLocaleString()} total now`} /> },
              {
                key: "consistency",
                header: "War consistency",
                role: "metric",
                width: "140px",
                cell: (member) => (
                  <Stacked
                    value={member.participationConsistency === null ? <span className="sc-muted">{formatPercent(null)}</span> : <RateBar kind="usage" value={member.participationConsistency}>{formatPercent(member.participationConsistency)}</RateBar>}
                    note={`${member.warWeeksParticipated}/${member.warWeeksObserved} completed observed weeks`}
                  />
                ),
              },
              {
                key: "recentWar",
                header: "Recent war",
                role: "text",
                cell: (member) => (
                  <Stacked
                    value={member.recentFame === null ? "No data" : `${member.recentFame.toLocaleString()} fame`}
                    note={(
                      <>
                        {member.recentDecksUsed ?? "—"} decks · {member.recentBoatAttacks ?? "—"} boat attacks · {member.recentRepairPoints ?? "—"} repair
                        <br />
                        Fame trend {signed(member.fameTrend)} · {member.recentMissedDecks ?? "—"} missed in latest completed week
                      </>
                    )}
                  />
                ),
              },
            ]}
            rows={filtered}
            getRowKey={(member) => member.tag}
            caption="Roster attention"
            manualSort
            stickyHeader={false}
            empty={<EmptyState compact title="No members match the current filters." />}
            expandLabel={(member) => `Show details for ${member.name}`}
          />
        )}
        <p className="sc-caption">
          Completed River Race weeks assume 16 available decks (4 per battle day). Current-week unused decks are not called
          “missed” because the day may still be in progress. Consistency uses only completed weeks where the API listed that member.
        </p>
      </section>

      <section className="sc-stack" aria-labelledby="activity-title">
        <SectionHeader id="activity-title" title="Roster activity" action={<span className="sc-caption">Latest 100 retained events</span>} />
        {!data.events.length ? (
          <EmptyState
            compact
            title="No changes have been detected yet."
            detail="The first observation establishes a baseline; joins, leaves, role changes, and seven-day inactivity crossings appear after later observations."
          />
        ) : (
          <Card flush>
            <ol className="cr-timeline">
              {data.events.map((event) => (
                <li key={event.id}>
                  <Badge tone={eventTone[event.kind]}>{eventLabel[event.kind]}</Badge>
                  <div className="sc-stack cr-tight">
                    <strong>{event.summary}</strong>
                    <p className="sc-caption">{event.detail}</p>
                  </div>
                  <time className="sc-caption sc-num" dateTime={new Date(event.observedAt).toISOString()}>{formatDate(event.observedAt)}</time>
                </li>
              ))}
            </ol>
          </Card>
        )}
      </section>

      <p className="sc-caption">
        Observation window: {formatDate(data.observationWindow.firstObservedAt)} to {formatDate(data.observationWindow.lastObservedAt)}.
        {" "}{data.observationWindow.snapshotsRead} retained clan snapshots were read for this view.
      </p>
    </>
  );
}

const eventTone: Record<ClanEventKind, BadgeTone> = {
  joined: "positive",
  left: "negative",
  roleChanged: "info",
  becameInactive: "warning",
  warDecksMissed: "warning",
};

const eventLabel: Record<ClanEventKind, string> = {
  joined: "Joined",
  left: "Left",
  roleChanged: "Role",
  becameInactive: "Inactive",
  warDecksMissed: "War decks",
};

function Stacked({ value, note }: { value: ReactNode; note: ReactNode }) {
  return (
    <span className="cr-stacked">
      <span className="cr-stacked__value">{value}</span>
      <span className="cr-stacked__note sc-caption">{note}</span>
    </span>
  );
}

function AttentionCell({ member }: { member: ClanManagementMember }) {
  const label = member.attention === "recognition" ? "Promotion attention" : member.attention === "checkIn" ? "Demotion attention" : "No signal";
  const tone: BadgeTone = member.attention === "recognition" ? "positive" : member.attention === "checkIn" ? "warning" : "neutral";
  return (
    <span className="cr-stacked">
      <Badge tone={tone}>{label}</Badge>
      {member.attentionReasons.length ? (
        <details className="cr-reasons">
          <summary>Why?</summary>
          <ul>{member.attentionReasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        </details>
      ) : null}
    </span>
  );
}

function Delta({ value }: { value: number }) {
  if (value === 0) return <span className="cr-delta cr-delta--flat">±0</span>;
  return <span className={`cr-delta cr-delta--${value > 0 ? "up" : "down"}`}>{signed(value)}</span>;
}
