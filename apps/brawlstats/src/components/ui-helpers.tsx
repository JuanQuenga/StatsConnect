import { AlertCircle, CheckCircle2, Info, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState as ShellEmptyState, Notice } from "@statsconnect/site-ui";

/** Page status line (loading, error, success, info) on the shared Notice. */
export function PageStatus({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "loading" | "error" | "success";
  children: ReactNode;
  className?: string;
}) {
  const shell = tone === "error" ? "negative" : tone === "success" ? "positive" : "neutral";
  const icon = tone === "loading"
    ? <Loader2 className="motion-safe:animate-spin" />
    : tone === "error" ? <AlertCircle /> : tone === "success" ? <CheckCircle2 /> : <Info />;
  return (
    <Notice tone={shell} icon={icon} role="status" className={className}>
      {children}
    </Notice>
  );
}

export function EmptyState({ title, detail, compact }: { title: string; detail?: string; compact?: boolean }) {
  return <ShellEmptyState title={title} detail={detail} compact={compact} />;
}
