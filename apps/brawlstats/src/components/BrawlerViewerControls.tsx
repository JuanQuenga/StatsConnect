import { Pause, Play, ScanFace, Spline } from "lucide-react";
import type { ViewerFeature } from "@/lib/brawler-viewer-contract";

type BrawlerViewerControlsProps = {
  readonly playing: boolean;
  readonly playbackAvailable?: boolean;
  readonly skinOptions?: readonly { readonly id: string; readonly label: string }[];
  readonly animationOptions?: readonly { readonly key: string; readonly label: string }[];
  readonly selectedSkin?: string;
  readonly selectedAnimation?: string;
  readonly onSelectSkin?: (skinId: string) => void;
  readonly onSelectAnimation?: (animationKey: string) => void;
  readonly face: ViewerFeature;
  readonly outline: ViewerFeature;
  readonly faceEnabled?: boolean;
  readonly outlineEnabled?: boolean;
  readonly onTogglePlaying: () => void;
  readonly onToggleFace?: () => void;
  readonly onToggleOutline?: () => void;
};

/** Catalog labels read "Win Anim / Hero Screen Anim"; the chips drop the "Anim" suffix. */
function chipLabel(label: string): string {
  return label.split(" / ").map((part) => part.replace(/\s*Anim(ation)?$/i, "").trim()).join(" / ");
}

export function BrawlerViewerControls({ playing, playbackAvailable = true, skinOptions = [], animationOptions = [], selectedSkin, selectedAnimation, onSelectSkin, onSelectAnimation, face, outline, faceEnabled = false, outlineEnabled = false, onTogglePlaying, onToggleFace, onToggleOutline }: BrawlerViewerControlsProps) {
  const skinIndex = skinOptions.findIndex((skin) => skin.id === selectedSkin);
  return (
    <div className="relative z-[2] m-3 flex flex-col gap-2 rounded-card border border-border bg-card/90 p-2 backdrop-blur-sm">
      <div className="flex items-center gap-2">
        <button type="button" className="grid size-8 shrink-0 place-items-center rounded-control border border-input bg-secondary text-foreground hover:bg-popover disabled:opacity-50 aria-pressed:border-primary aria-pressed:text-primary focus-visible:outline-2 focus-visible:outline-ring" onClick={onTogglePlaying} disabled={!playbackAvailable} aria-label={playbackAvailable ? (playing ? "Pause animation" : "Play animation") : "Static pose"}>
          {playing && playbackAvailable ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
        </button>
        {skinOptions.length > 1 ? (
          <label className="relative flex min-w-0 flex-1 items-center">
            <span className="sr-only">Skin</span>
            <select className="h-8 w-full cursor-pointer appearance-none rounded-control border border-input bg-secondary pr-12 pl-2.5 text-sm text-foreground" value={selectedSkin} onChange={(event) => onSelectSkin?.(event.target.value)}>
              {skinOptions.map((skin) => <option key={skin.id} value={skin.id}>{skin.label}</option>)}
            </select>
            <small className="pointer-events-none absolute right-2.5 text-caption text-sc-fg-3 tabular-nums" aria-hidden>{skinIndex + 1}/{skinOptions.length}</small>
          </label>
        ) : skinOptions[0] ? <span className="truncate text-sm font-semibold">{skinOptions[0].label}</span> : null}
        <div className="ml-auto flex items-center gap-1.5">
          {face.kind === "available" ? (
            <button type="button" className="grid size-8 shrink-0 place-items-center rounded-control border border-input bg-secondary text-foreground hover:bg-popover disabled:opacity-50 aria-pressed:border-primary aria-pressed:text-primary focus-visible:outline-2 focus-visible:outline-ring" onClick={onToggleFace} aria-pressed={faceEnabled} aria-label="Animated face" title="Animated face">
              <ScanFace className="size-4" aria-hidden />
            </button>
          ) : null}
          {outline.kind === "available" ? (
            <button type="button" className="grid size-8 shrink-0 place-items-center rounded-control border border-input bg-secondary text-foreground hover:bg-popover disabled:opacity-50 aria-pressed:border-primary aria-pressed:text-primary focus-visible:outline-2 focus-visible:outline-ring" onClick={onToggleOutline} aria-pressed={outlineEnabled} aria-label="Outline" title="Outline">
              <Spline className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>
      </div>
      {animationOptions.length > 1 ? (
        <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Animation">
          {animationOptions.map((animation) => (
            <button key={animation.key} type="button" className="shrink-0 rounded-pill border border-transparent bg-secondary px-2.5 py-1 text-caption font-semibold whitespace-nowrap text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:text-foreground" aria-pressed={animation.key === selectedAnimation} onClick={() => onSelectAnimation?.(animation.key)} title={animation.label}>
              {chipLabel(animation.label)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
