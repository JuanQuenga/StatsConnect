import { Check, Download, Link2, Loader2 } from "lucide-react";
import { useState } from "react";
import { Button, FilterBar, Select } from "@statsconnect/site-ui";
import { gameModeImageUrl } from "@/lib/artwork";
import { useI18n } from "@/lib/i18n";
import type { TrophyBucket } from "@/lib/meta";
import type { ModeVolume } from "@/lib/meta-board";
import type { MetaTrendWindow } from "@/lib/types";
import type { MetaLookups } from "./shared";

const TROPHY_OPTIONS: Array<[TrophyBucket, string | null]> = [["all", null], ["0-499", "0–499"], ["500-999", "500–999"], ["1000+", "1000+"]];
const WINDOW_OPTIONS: MetaTrendWindow[] = ["7", "30", "90", "all"];
const ALL_MODES = "all";

export function MetaControls({
  trophy,
  window: trendWindow,
  mode,
  modes,
  lookups,
  updating,
  canExport,
  onChange,
  onExport,
}: {
  trophy: TrophyBucket;
  window: MetaTrendWindow;
  mode?: number;
  modes: ModeVolume[];
  lookups: MetaLookups;
  updating: boolean;
  canExport: boolean;
  onChange: (patch: { trophy?: TrophyBucket; window?: MetaTrendWindow; mode?: number | undefined }) => void;
  onExport: () => void;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const modeIds = modes.map((item) => item.modeId);
  if (mode !== undefined && !modeIds.includes(mode)) modeIds.unshift(mode);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <FilterBar
      label={t("meta.filters")}
      filters={
        <>
          <Select
            size="sm"
            label={t("meta.trophyRange")}
            value={trophy}
            onValueChange={(value) => onChange({ trophy: value })}
            options={TROPHY_OPTIONS.map(([value, range]) => ({ value, label: range ?? t("meta.all") }))}
          />
          <Select
            size="sm"
            label={t("meta.window")}
            value={trendWindow}
            onValueChange={(value) => onChange({ window: value })}
            options={WINDOW_OPTIONS.map((value) => ({ value, label: value === "all" ? t("meta.all") : t("meta.windowDays", { count: value }) }))}
          />
          <Select
            size="sm"
            label={t("meta.gameMode")}
            value={mode === undefined ? ALL_MODES : String(mode)}
            onValueChange={(value) => onChange({ mode: value === ALL_MODES ? undefined : Number(value) })}
            options={[
              { value: ALL_MODES, label: t("meta.allModes") },
              ...modeIds.map((id) => {
                const info = lookups.modes.get(id);
                return {
                  value: String(id),
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <img src={info?.imageUrl || gameModeImageUrl(id)} alt="" className="size-4 object-contain" />
                      {info?.name || id}
                    </span>
                  ),
                };
              }),
            ]}
          />
        </>
      }
      actions={
        <>
          {updating ? <Loader2 className="size-4 text-muted-foreground motion-safe:animate-spin" aria-label={t("common.loading")} /> : null}
          <Button size="icon-sm" variant="secondary" aria-label={copied ? t("meta.copied") : t("meta.copyLink")} title={copied ? t("meta.copied") : t("meta.copyLink")} onClick={() => void copyLink()} icon={copied ? <Check /> : <Link2 />} />
          <Button size="icon-sm" variant="secondary" aria-label={t("meta.exportCsv")} title={t("meta.exportCsv")} onClick={onExport} disabled={!canExport} icon={<Download />} />
        </>
      }
    />
  );
}
