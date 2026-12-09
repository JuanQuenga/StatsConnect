import type { ErrorComponentProps } from "@tanstack/react-router";
import {
  formatTechnicalError,
  getErrorReference,
  type AppErrorFallbackProps,
} from "@statsconnect/site-errors";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { useEffect, useRef } from "react";
import { buttonClassName } from "@statsconnect/site-ui";
import { useI18n } from "@/lib/i18n";
import { routePath } from "@/lib/paths";

type ErrorCopy = {
  description: string;
  details: string;
  home: string;
  reference: string;
  retry: string;
  title: string;
};

type ErrorPageProps = {
  copy: ErrorCopy;
  error: unknown;
  reference: string;
  retry: () => void;
};

const fallbackCopy: ErrorCopy = {
  description: "This page could not be displayed. Your saved profiles and settings are safe.",
  details: "Technical details",
  home: "Return to StatsConnect Brawl Stars",
  reference: "Error reference: {reference}",
  retry: "Try again",
  title: "We hit a snag",
};

function ErrorPage({ copy, error, reference, retry }: ErrorPageProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-page items-center justify-center px-4 py-8">
      <section
        role="alert"
        aria-labelledby="app-error-title"
        className="w-full max-w-2xl rounded-hero border border-border bg-card px-6 py-12 text-center md:px-10"
      >
        <div
          className="mx-auto mb-6 flex size-12 items-center justify-center rounded-card border border-negative/40 text-negative"
          aria-hidden
        >
          <AlertTriangle className="size-6" />
        </div>
        <h1
          ref={headingRef}
          id="app-error-title"
          tabIndex={-1}
          className="mt-3 font-display text-display-lg uppercase outline-none"
        >
          {copy.title}
        </h1>
        <p className="mx-auto mt-4 max-w-lg leading-relaxed text-muted-foreground">
          {copy.description}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button type="button" className={buttonClassName({ variant: "primary" })} onClick={retry}>
            <RefreshCw className="size-4" aria-hidden />
            {copy.retry}
          </button>
          <a href={routePath("/")} className={buttonClassName({ variant: "secondary" })}>
            {copy.home}
          </a>
        </div>
        <p className="mt-7 text-xs text-muted-foreground">
          {copy.reference.replace("{reference}", reference)}
        </p>
        {import.meta.env.DEV ? (
          <details className="mt-5 text-left text-xs text-muted-foreground">
            <summary className="cursor-pointer text-center">{copy.details}</summary>
            <pre className="mt-3 max-h-48 overflow-auto rounded-card border border-border bg-background p-4 whitespace-pre-wrap">
              {formatTechnicalError(error)}
            </pre>
          </details>
        ) : null}
      </section>
    </main>
  );
}

export function BrawlStatsRouteError({ error }: ErrorComponentProps) {
  const { t } = useI18n();
  const copy: ErrorCopy = {
    description: t("error.description"),
    details: t("error.details"),
    home: t("error.home"),
    reference: t("error.reference", { reference: getErrorReference(error) }),
    retry: t("error.retry"),
    title: t("error.title"),
  };

  return (
    <ErrorPage
      copy={copy}
      error={error}
      reference={getErrorReference(error)}
      retry={() => window.location.reload()}
    />
  );
}

export function BrawlStatsFatalError({ error, reference }: AppErrorFallbackProps) {
  return (
    <ErrorPage
      copy={fallbackCopy}
      error={error}
      reference={reference}
      retry={() => window.location.reload()}
    />
  );
}
