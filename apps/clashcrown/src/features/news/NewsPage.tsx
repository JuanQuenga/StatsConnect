import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAction } from "convex/react";
import { ExternalLink, Newspaper, RefreshCcw } from "lucide-react";
import { Button, Card as Panel, EmptyState, Notice, Page, PageHeader, Skeleton } from "@statsconnect/site-ui";
import { datedOfficialNews, officialArchiveUrl, type OfficialNewsArticle, type OfficialNewsPayload } from "@/lib/clash/news";
import { errorMessage, isConvexConfigured } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import { useI18n } from "@/lib/i18n";
import { officialNewsAction } from "@/lib/news";

const DATED_INDEX_CHECKED_AT = Date.UTC(2026, 7, 5, 12);

/** Official Supercell headlines, linked to the original articles. */
export default function NewsPage() {
  const { t } = useI18n();
  useDocumentHead({
    title: `${t("news.title")} | StatsConnect · Clash Royale statistics`,
    description: t("news.description"),
    meta: [
      { attribute: "property", key: "og:title", content: `${t("news.title")} | StatsConnect · Clash Royale statistics` },
      { attribute: "property", key: "og:description", content: t("news.description") },
    ],
    canonical: "/news",
  });
  return isConvexConfigured ? <LiveNews /> : <StaticNews />;
}

function LiveNews() {
  const { locale, t } = useI18n();
  const getOfficialNews = useAction(officialNewsAction);
  const [refreshKey, setRefreshKey] = useState(0);
  const query = useQuery({
    queryKey: ["official-news", locale, refreshKey],
    // The public page may re-run the cached request, but cannot bypass the
    // server cache reserved for the protected admin path.
    queryFn: () => getOfficialNews({ locale }),
    retry: false,
  });

  return (
    <NewsLayout
      payload={query.data}
      loading={query.isLoading}
      error={query.error ? errorMessage(query.error) : null}
      refreshing={query.isFetching && !query.isLoading}
      onRefresh={() => setRefreshKey((value) => value + 1)}
      disclosure={query.data?.stale ? t("news.stale") : null}
    />
  );
}

function StaticNews() {
  const { locale, t } = useI18n();
  return (
    <NewsLayout
      payload={{ articles: datedOfficialNews, fetchedAt: DATED_INDEX_CHECKED_AT, stale: true, locale, sourceUrl: officialArchiveUrl[locale] }}
      loading={false}
      error={null}
      refreshing={false}
      disclosure={t("news.static")}
    />
  );
}

function NewsLayout({ payload, loading, error, refreshing, disclosure, onRefresh }: {
  payload?: OfficialNewsPayload;
  loading: boolean;
  error: string | null;
  refreshing: boolean;
  disclosure: string | null;
  onRefresh?: () => void;
}) {
  const { formatDate, formatNumber, locale, t } = useI18n();
  const sourceUrl = payload?.sourceUrl ?? officialArchiveUrl.en;

  return (
    <Page className="cr-page-stack">
      <PageHeader
        title={t("news.title")}
        description={<>{t("news.description")} {locale === "es" ? "StatsConnect solo guarda los metadatos del titular y siempre te lleva al artículo original." : "StatsConnect stores only headline metadata and always sends you to the original article."}</>}
        meta={(
          <span className="cr-row-actions">
            {onRefresh ? (
              <Button size="sm" variant="ghost" onClick={onRefresh} disabled={refreshing} icon={<RefreshCcw className={refreshing ? "cr-spin" : undefined} />}>
                {refreshing ? t("common.refreshing") : t("common.refresh")}
              </Button>
            ) : null}
            <Button size="sm" href={sourceUrl} target="_blank" rel="noopener noreferrer" iconEnd={<ExternalLink />}>{t("common.source")}</Button>
          </span>
        )}
      />

      {disclosure ? <Notice tone="warning">{disclosure}</Notice> : null}
      {payload ? (
        <p className="sc-caption sc-num">
          {t("common.lastUpdated")}: {formatDate(payload.fetchedAt, { dateStyle: "medium", timeStyle: "short" })}
          {" · "}{formatNumber(payload.articles.length)} {payload.articles.length === 1 ? (locale === "es" ? "artículo" : "article") : (locale === "es" ? "artículos" : "articles")}
        </p>
      ) : null}

      {loading ? (
        <div className="cr-news-grid" role="status" aria-label={t("news.loading")}>
          {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} shape="block" height={260} />)}
        </div>
      ) : null}
      {error ? (
        <Notice tone="negative" icon={<Newspaper />} action={<Button size="sm" href={sourceUrl} target="_blank" rel="noopener noreferrer" iconEnd={<ExternalLink />}>{t("news.open")}</Button>}>
          {t("news.error")} {error}
        </Notice>
      ) : null}
      {!loading && !error && payload && !payload.articles.length ? <EmptyState icon={<Newspaper />} title={t("news.empty")} /> : null}
      {payload?.articles.length ? <NewsGrid articles={payload.articles} formatDate={formatDate} readLabel={t("news.open")} label={t("news.title")} /> : null}
    </Page>
  );
}

function NewsGrid({ articles, formatDate, readLabel, label }: { articles: OfficialNewsArticle[]; formatDate: (value: string | number | Date) => string; readLabel: string; label: string }) {
  return (
    <section className="cr-news-grid" aria-label={label}>
      {articles.map((article) => (
        <Panel as="article" key={article.url} flush className="cr-news-card">
          <a href={article.url} target="_blank" rel="noopener noreferrer" className="cr-news-card__media" tabIndex={-1} aria-hidden="true">
            {article.imageUrl ? <img src={article.imageUrl} alt="" width={720} height={405} loading="lazy" decoding="async" /> : <Newspaper />}
          </a>
          <div className="cr-news-card__body">
            <p className="sc-caption">{article.category} · <time dateTime={String(article.publishedAt)}>{formatDate(article.publishedAt)}</time></p>
            <h2 className="cr-news-card__title">{article.title}</h2>
            <a href={article.url} target="_blank" rel="noopener noreferrer" className="sc-link cr-inline-icon cr-news-card__read">
              {readLabel} <ExternalLink aria-hidden="true" />
              <span className="sc-visually-hidden"> (opens in a new tab)</span>
            </a>
          </div>
        </Panel>
      ))}
    </section>
  );
}
