import { Button, Card, CardBody, Notice, Page, Skeleton, SkeletonText } from "@statsconnect/site-ui";
import type { ReactNode } from "react";
import { useI18n } from "@/lib/i18n";

/**
 * Loading, error and setup states for Network Shell routes. Each keeps the
 * legacy state's single `h1` so the route's heading outline is unchanged while
 * data loads or fails.
 */
export function PageLoading({ label }: { label: string }) {
  const { t } = useI18n();
  return (
    <Page className="cr-state">
      <div role="status" aria-live="polite" className="cr-state__body">
        <h1 className="cr-state__title">{t("common.loading")} {label}</h1>
        <p className="sc-muted">{t("state.loadingCopy")}</p>
      </div>
      <div className="cr-state__skeleton" aria-hidden="true">
        <Skeleton shape="block" height={168} />
        <div className="cr-state__skeleton-row">
          <Skeleton shape="block" height={72} />
          <Skeleton shape="block" height={72} />
          <Skeleton shape="block" height={72} />
          <Skeleton shape="block" height={72} />
        </div>
        <Card><CardBody><SkeletonText lines={4} /></CardBody></Card>
      </div>
    </Page>
  );
}

export function PageError({ message, action }: { message: string; action?: ReactNode }) {
  const { t } = useI18n();
  return (
    <Page className="cr-state">
      <div className="cr-state__body">
        <h1 className="cr-state__title">{t("state.errorTitle")}</h1>
        <Notice tone="negative" action={action ?? <Button href="/players" size="sm">{t("state.tryAnother")}</Button>}>{message}</Notice>
      </div>
    </Page>
  );
}

export function PageSetup({ feature }: { feature: string }) {
  const { t } = useI18n();
  return (
    <Page className="cr-state">
      <div className="cr-state__body">
        <h1 className="cr-state__title">{t("state.setupTitle")}: {feature}</h1>
        <Notice tone="warning" action={<Button href="/" size="sm">{t("state.viewHome")}</Button>}>{t("state.setupCopy")}</Notice>
      </div>
    </Page>
  );
}
