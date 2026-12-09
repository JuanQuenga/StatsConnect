import { Card, CardBody, Notice, Page, Skeleton } from "@statsconnect/site-ui";
import type { ReactNode } from "react";

type Tone = "loading" | "error" | "success" | "info";

const noticeTone = { loading: "neutral", error: "negative", success: "positive", info: "info" } as const;

/** Inline state message under a form or list. */
export function PageStatus({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <Notice tone={noticeTone[tone]} className={className}>
      {children}
    </Notice>
  );
}

/** Whole-page loading placeholder: title row, a stat row and three list rows. */
export function LoadingState({ label = "Loading" }: { label?: string }) {
  return (
    <Page>
      <div role="status" aria-live="polite" aria-label={label} className="hub-stack">
        <span className="sc-visually-hidden">{label}</span>
        <Skeleton width="7rem" />
        <Skeleton shape="block" width="min(28rem, 70%)" height="2.75rem" />
        <div className="hub-grid">
          {[0, 1, 2, 3].map((index) => <Skeleton key={index} shape="block" height="5.5rem" />)}
        </div>
        {[0, 1, 2].map((index) => <Skeleton key={index} shape="block" height="2.5rem" />)}
      </div>
    </Page>
  );
}

/** Whole-page error: the page's h1 plus the reason and an optional action. */
export function ErrorState({ title = "Something went wrong", detail, action }: { title?: string; detail?: string; action?: ReactNode }) {
  return (
    <Page>
      <Card className="hub-narrow">
        <CardBody className="hub-stack">
          <h1 className="sc-page-header__title">{title}</h1>
          {detail ? <Notice tone="negative">{detail}</Notice> : null}
          {action ? <div>{action}</div> : null}
        </CardBody>
      </Card>
    </Page>
  );
}
