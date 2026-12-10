import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Activity, Database, ExternalLink, RefreshCw, Radar, TriangleAlert } from "lucide-react";
import { Badge, Button, Card, CardHeader, DataTable, Page, PageHeader, StatCard, StatGrid, type DataTableColumn } from "@statsconnect/site-ui";
import { PageStatus } from "@/components/ui-helpers";
import { fetchPipelineStatus, type PipelineStatus } from "@/lib/pipeline";

const hubOrigin = (import.meta.env.VITE_STATSCONNECT_ORIGIN || "https://statsconnect.app").replace(/\/$/, "");

export const Route = createFileRoute("/beta")({
  component: PipelineBetaPage,
  head: () => ({
    meta: [
      { title: "Data Pipeline Beta · StatsConnect Brawl Stars" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
});

function PipelineBetaPage() {
  const statusQuery = useQuery({
    queryKey: ["pipeline-status"],
    queryFn: fetchPipelineStatus,
    refetchInterval: 5 * 60_000,
    refetchIntervalInBackground: false,
  });

  const status = statusQuery.data;
  const latestCrawl = status?.recentRuns.find((run) => run.job === "crawl");
  const latestDiscovery = status?.recentRuns.find((run) => run.job === "discover");
  const healthy = Boolean(status?.controls.crawlerEnabled && latestCrawl?.ok && latestDiscovery?.ok);
  const needsConfiguration = latestDiscovery?.note?.includes("not configured") ?? false;

  return (
    <Page className="flex flex-col gap-4">
      <PageHeader
        eyebrow={
          <span className="inline-flex flex-wrap items-center gap-2 normal-case">
            <Badge tone="accent">Beta</Badge>
            <Badge tone={needsConfiguration ? "warning" : healthy ? "positive" : latestCrawl || latestDiscovery ? "negative" : "neutral"}>
              {needsConfiguration
                ? "Configuration required"
                : latestCrawl || latestDiscovery
                  ? healthy
                    ? "Crawler online"
                    : "Needs attention"
                  : "Awaiting first run"}
            </Badge>
          </span>
        }
        title="Crawler control room"
        description="Live coverage and run telemetry for the battle-log crawler behind StatsConnect Brawl Stars map and team insights. Rankings and club rosters expand the durable crawl queue; one-time player lookups stay cache-only."
        meta={
          <span className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void statusQuery.refetch()} disabled={statusQuery.isFetching} icon={<RefreshCw className={statusQuery.isFetching ? "motion-safe:animate-spin" : ""} />}>
              Refresh
            </Button>
            <Button href={hubOrigin} variant="primary" iconEnd={<ExternalLink />}>
              StatsConnect hub
            </Button>
          </span>
        }
      />

      {statusQuery.isLoading ? <PageStatus tone="loading">Loading crawler telemetry…</PageStatus> : null}
      {statusQuery.error ? (
        <PageStatus tone="error">
          {statusQuery.error instanceof Error ? statusQuery.error.message : "Crawler telemetry is unavailable."}
        </PageStatus>
      ) : null}

      {status && !status.controls.crawlerEnabled ? (
        <PageStatus tone="error">The Brawl crawler kill switch is active. Cached player data remains available.</PageStatus>
      ) : null}

      {status ? <PipelineDashboard status={status} /> : null}
    </Page>
  );
}

function PipelineDashboard({ status }: { status: PipelineStatus }) {
  const counters = new Map(status.counters.map((counter) => [counter.name, counter.value]));
  const statCards = [
    {
      label: "Crawl targets",
      value: cappedNumber(status.targets.total, status.targets.capped),
      detail: `${cappedNumber(status.targets.due, status.targets.capped)} due · ${number(status.targets.expiring)} legacy expiring`,
      icon: Radar,
    },
    {
      label: "Battles · 24h",
      value: cappedNumber(status.battlesLast24Hours.count, status.battlesLast24Hours.capped),
      detail: `${number(counters.get("battles_ingested") || 0)} ingested by crawler`,
      icon: Database,
    },
    {
      label: "API calls · current hour",
      value: cappedNumber(status.apiCallsLastHour.total, status.apiCallsLastHour.capped),
      detail: `${number(status.apiCallsLastHour.failures)} failed · ${number(status.apiCallsLastHour.rateLimited)} rate limited`,
      icon: Activity,
    },
    {
      label: "Lifetime failures",
      value: number(counters.get("api_failures") || 0),
      detail: `${number(status.controls.crawlReserved)}/${number(status.controls.crawlHourlyLimit)} crawl budget reserved`,
      icon: TriangleAlert,
    },
  ] as const;

  type Run = PipelineStatus["recentRuns"][number];
  const columns: DataTableColumn<Run>[] = [
    { key: "job", header: "Job", role: "entity", cell: (run) => <span className="font-medium capitalize">{run.job}</span> },
    {
      key: "status",
      header: "Status",
      role: "text",
      width: "112px",
      cell: (run) => {
        const running = !run.finishedAt;
        return <Badge tone={running ? "info" : run.ok ? "positive" : "negative"}>{running ? "Running" : run.ok ? "Complete" : "Failed"}</Badge>;
      },
    },
    { key: "started", header: "Started", role: "text", width: "128px", cell: (run) => <span title={new Date(run.startedAt).toLocaleString()}>{relativeTime(run.startedAt)}</span> },
    { key: "discovered", header: "Discovered", role: "metric", width: "104px", cell: (run) => number(run.discovered || 0) },
    { key: "fetched", header: "Fetched", role: "metric", primary: true, width: "96px", cell: (run) => number(run.fetched || 0) },
    { key: "battles", header: "Battles", role: "metric", width: "96px", cell: (run) => number(run.battles || 0) },
    { key: "failures", header: "Failures", role: "metric", width: "96px", cell: (run) => number(run.failures || 0) },
    { key: "note", header: "Note", role: "text", cell: (run) => <span className="block truncate text-muted-foreground" title={run.note}>{run.note || "—"}</span> },
  ];

  return (
    <>
      <StatGrid columns={4}>
        {statCards.map((stat) => {
          const Icon = stat.icon;
          return <StatCard key={stat.label} label={stat.label} value={stat.value} hint={stat.detail} icon={<Icon className="size-3.5" />} />;
        })}
      </StatGrid>

      <Card flush>
        <CardHeader title="Recent pipeline runs" level={2}>
          <p className="text-caption text-muted-foreground">Discovery refreshes durable targets every six hours. Battle logs poll adaptively; profiles refresh separately.</p>
        </CardHeader>
        {status.recentRuns.length ? (
          <DataTable caption="Recent pipeline runs" columns={columns} rows={status.recentRuns} getRowKey={(run) => run.id} stickyHeader={false} />
        ) : (
          <div className="p-4"><PageStatus>The crawler is deployed and waiting for its first scheduled run.</PageStatus></div>
        )}
      </Card>

      <p className="text-center text-caption text-sc-fg-3">
        Updated {new Date(status.now).toLocaleString()} · This beta page is intentionally excluded from search indexes.
      </p>
    </>
  );
}

function number(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function cappedNumber(value: number, capped: boolean): string {
  return `${number(value)}${capped ? "+" : ""}`;
}

function relativeTime(timestamp: number): string {
  const seconds = Math.round((timestamp - Date.now()) / 1_000);
  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (Math.abs(seconds) < 60) return formatter.format(seconds, "second");
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");
  return formatter.format(Math.round(hours / 24), "day");
}
