import type { CSSProperties } from "react";
import { Badge, Card, CardBody, CardHeader, Skeleton } from "@statsconnect/site-ui";
import type { Player } from "@/lib/clash/domain";
import { isConvexConfigured } from "@/lib/convex";
import { playerActivityQuery, type PlayerActivityReport } from "@/lib/analytics";
import { useI18n } from "@/lib/i18n";
import { useConvexOneShot } from "@/lib/useConvexOneShot";

type ActivityDay = PlayerActivityReport["days"][number];
const WINDOW_DAYS = 90;

/**
 * 90-day battle activity. Live profiles read the observed calendar from the
 * Platform Backend; the demo profile and builds without Convex fall back to
 * the battle log. The query sits in its own component so a build without a
 * Convex provider never calls it.
 */
export function ActivityCalendar({ player, isDemo = false }: { player: Player; isDemo?: boolean }) {
  if (isDemo || !isConvexConfigured) return <ActivityGrid report={fallbackReport(player)} source="battle-log" isDemo={isDemo} />;
  return <LiveActivity player={player} />;
}

function LiveActivity({ player }: { player: Player }) {
  const report = useConvexOneShot(playerActivityQuery, { tag: player.tag }, { staleTime: 5 * 60_000 });
  if (!report) {
    return (
      <Card aria-labelledby="profile-activity">
        <CardHeader title={<span id="profile-activity">90-day battle activity</span>} action={<Badge>Loading</Badge>} />
        <CardBody>
          <div role="status" aria-label="Loading activity calendar"><Skeleton shape="block" height={112} /></div>
        </CardBody>
      </Card>
    );
  }
  return <ActivityGrid report={report} source="observed" />;
}

function ActivityGrid({ report, source, isDemo = false }: { report: PlayerActivityReport; source: "observed" | "battle-log"; isDemo?: boolean }) {
  const { formatNumber, locale } = useI18n();
  const days = calendarDays(report.days);
  const weeks = activityWeeks(days);
  const months = monthLabels(weeks, locale);
  const startDay = days[0]?.day ?? "";
  const endDay = days.at(-1)?.day ?? "";
  const rows = report.days.filter((day) => day.day >= startDay && day.day <= endDay);
  const battles = rows.reduce((total, day) => total + day.battles, 0);
  const wins = rows.reduce((total, day) => total + day.wins, 0);
  const losses = rows.reduce((total, day) => total + day.losses, 0);
  const draws = rows.reduce((total, day) => total + day.draws, 0);
  const activeDays = rows.filter((day) => day.battles > 0).length;
  const observed = source === "observed";

  if (!battles) {
    return (
      <Card aria-labelledby="profile-activity">
        <CardHeader title={<span id="profile-activity">Battle activity</span>} />
        <CardBody><p className="sc-muted">StatsConnect hasn&rsquo;t recorded any battles for this player in the last 90 days yet. Activity fills in as their battles are seen.</p></CardBody>
      </Card>
    );
  }

  const style = { "--cr-weeks": weeks.length } as CSSProperties;
  return (
    <Card aria-labelledby="profile-activity">
      <CardHeader
        title={<span id="profile-activity">90-day battle activity</span>}
        action={<Badge tone={observed ? "info" : "neutral"}>{isDemo ? "Demo log" : observed ? "Observed" : "Battle log"}</Badge>}
      />
      <CardBody className="sc-stack">
        <p className="sc-caption">
          {observed
            ? "Battles recorded by StatsConnect in UTC. A blank day means no battle was observed, not confirmed inactivity."
            : "A compact fallback from this profile’s current battle log. It is not a complete 90-day history."}
        </p>
        <div className="cr-activity">
          <div className="cr-activity__calendar">
            <div className="cr-activity__months" style={style} aria-hidden="true">
              {months.map((segment, index) => <span key={`${segment.label}-${index}`} style={{ gridColumn: `span ${segment.span}` }}>{segment.span > 1 ? segment.label : ""}</span>)}
            </div>
            <div className="cr-activity__grid" style={style} role="grid" aria-label="Battles by UTC day">
              {weeks.flatMap((week, weekIndex) => week.map((day, dayIndex) => (
                day ? (
                  <span key={day.day} role="gridcell" aria-label={activityLabel(day, formatNumber)} title={activityLabel(day, formatNumber)} className={`cr-activity__cell cr-activity__cell--${activityLevel(day.battles)}`} />
                ) : <span key={`empty-${weekIndex}-${dayIndex}`} className="cr-activity__cell cr-activity__cell--blank" aria-hidden="true" />
              )))}
            </div>
          </div>
          <dl className="cr-facts cr-activity__summary">
            <div><dt>Recorded battles</dt><dd>{formatNumber(battles)}</dd></div>
            <div><dt>Active days</dt><dd>{formatNumber(activeDays)} / {WINDOW_DAYS}</dd></div>
            <div><dt>Win rate</dt><dd>{Math.round((wins / battles) * 100)}%</dd></div>
            <div><dt>Record</dt><dd>{wins}W · {losses}L{draws ? ` · ${draws}D` : ""}</dd></div>
          </dl>
        </div>
        <p className="sc-caption">
          {observed
            ? `Coverage is limited to observed tracking${report.capped ? "; this window reached the 5,000-battle read cap" : ""}.`
            : "The official API battle log is limited and may omit older battles; connect tracking for an observed calendar."}
        </p>
      </CardBody>
    </Card>
  );
}

function calendarDays(rows: ActivityDay[]): ActivityDay[] {
  const values = new Map(rows.map((row) => [row.day, row]));
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return Array.from({ length: WINDOW_DAYS }, (_, index) => {
    const day = new Date(today);
    day.setUTCDate(today.getUTCDate() - (WINDOW_DAYS - 1 - index));
    const key = day.toISOString().slice(0, 10);
    return values.get(key) ?? { day: key, battles: 0, wins: 0, losses: 0, draws: 0 };
  });
}

function activityWeeks(days: ActivityDay[]) {
  const firstWeekday = new Date(`${days[0]?.day}T00:00:00Z`).getUTCDay();
  const calendar: Array<ActivityDay | null> = [...Array.from({ length: firstWeekday }, () => null), ...days];
  while (calendar.length % 7) calendar.push(null);
  return Array.from({ length: calendar.length / 7 }, (_, index) => calendar.slice(index * 7, index * 7 + 7));
}

function monthLabels(weeks: Array<Array<ActivityDay | null>>, locale: string) {
  const formatter = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const segments: Array<{ label: string; key: string; span: number }> = [];
  for (const week of weeks) {
    const day = week.find((item): item is ActivityDay => item !== null);
    if (!day) continue;
    const key = day.day.slice(0, 7);
    const previous = segments.at(-1);
    if (previous?.key === key) previous.span += 1;
    else segments.push({ label: formatter.format(new Date(`${day.day}T00:00:00Z`)), key, span: 1 });
  }
  return segments;
}

function activityLevel(battles: number) {
  if (battles === 0) return 0;
  if (battles < 3) return 1;
  if (battles < 6) return 2;
  if (battles < 10) return 3;
  return 4;
}

function activityLabel(day: ActivityDay, formatNumber: (value: number) => string) {
  return `${day.day}: ${formatNumber(day.battles)} ${day.battles === 1 ? "battle" : "battles"}, ${day.wins} wins, ${day.losses} losses${day.draws ? `, ${day.draws} draws` : ""}`;
}

function fallbackReport(player: Player): PlayerActivityReport {
  const days = new Map<string, ActivityDay>();
  for (const battle of player.battles) {
    const parsed = Date.parse(battle.date);
    if (Number.isNaN(parsed)) continue;
    const day = new Date(parsed).toISOString().slice(0, 10);
    const current = days.get(day) ?? { day, battles: 0, wins: 0, losses: 0, draws: 0 };
    current.battles += 1;
    current.wins += battle.result === "Win" ? 1 : 0;
    current.losses += battle.result === "Loss" ? 1 : 0;
    current.draws += battle.result === "Draw" ? 1 : 0;
    days.set(day, current);
  }
  return { windowDays: WINDOW_DAYS, capped: false, days: [...days.values()].sort((left, right) => left.day.localeCompare(right.day)) };
}
