import type { ErrorComponentProps } from "@tanstack/react-router";
import {
  formatTechnicalError,
  getErrorReference,
  type AppErrorFallbackProps,
} from "@statsconnect/site-errors";
import { Button, buttonClassName, Card, CardBody, Page } from "@statsconnect/site-ui";
import { RefreshCw } from "lucide-react";
import { useEffect, useRef } from "react";

type ErrorPageProps = {
  error: unknown;
  reference: string;
  retry: () => void;
};

function ErrorPage({ error, reference, retry }: ErrorPageProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <main className="sc-frame hub-error">
      <Page>
        <Card className="hub-narrow" role="alert" aria-labelledby="app-error-title">
          <CardBody className="hub-stack">
            <p className="sc-eyebrow">StatsConnect recovery</p>
            <h1 ref={headingRef} id="app-error-title" tabIndex={-1} className="sc-page-header__title">
              We hit a snag
            </h1>
            <p className="sc-muted">This page could not be displayed. Your saved profiles and settings are safe.</p>
            <div className="hub-actions">
              <Button variant="primary" icon={<RefreshCw />} onClick={retry}>
                Try again
              </Button>
              <a href={import.meta.env.BASE_URL} className={buttonClassName()}>
                Return to the lobby
              </a>
            </div>
            <p className="sc-caption">Error reference: {reference}</p>
            {import.meta.env.DEV ? (
              <details className="sc-caption">
                <summary>Technical details</summary>
                <pre className="hub-pre">{formatTechnicalError(error)}</pre>
              </details>
            ) : null}
          </CardBody>
        </Card>
      </Page>
    </main>
  );
}

export function StatsConnectRouteError({ error }: ErrorComponentProps) {
  return (
    <ErrorPage
      error={error}
      reference={getErrorReference(error)}
      retry={() => window.location.reload()}
    />
  );
}

export function StatsConnectFatalError({ error, reference }: AppErrorFallbackProps) {
  return (
    <ErrorPage
      error={error}
      reference={reference}
      retry={() => window.location.reload()}
    />
  );
}
