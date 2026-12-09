import { useMutation } from "@tanstack/react-query";
import { useStatsConnectAuth } from "@statsconnect/auth";
import { gameDestinationHref } from "@statsconnect/site-nav";
import { captureSiteEvent } from "@statsconnect/site-monitoring";
import { recordCommunitySuccess } from "@statsconnect/monetization";
import { Badge, Button, Input, PlayerHeader } from "@statsconnect/site-ui";
import { gameIcons } from "virtual:statsconnect-season-art";
import { ArrowLeft, ArrowRight, CheckCircle2, Search } from "lucide-react";
import { useState, type SubmitEvent } from "react";
import { PageStatus } from "@/components/ui-helpers";
import { navigateToApplication } from "@/lib/application-navigation";
import { gameHref } from "@/lib/hub-links";
import type { AdapterResult, GameId, ProfileSummary } from "@/lib/contracts";
import { gameName } from "@/lib/contracts";
import { dataClient } from "@/lib/data-client";
import { tagError } from "@/lib/tags";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "StatsConnect could not complete the request.";
}

export function ConnectTagForm({ game }: { game: GameId }) {
  const auth = useStatsConnectAuth();
  const [tag, setTag] = useState("");
  const [preview, setPreview] = useState<AdapterResult<ProfileSummary> | null>(null);
  const validation = tag.length > 0 ? tagError(tag) : null;
  const previewMutation = useMutation({
    mutationFn: () => dataClient.preview(game, tag),
    onSuccess: (result) => {
      captureSiteEvent("player_lookup_succeeded", { game });
      setPreview(result);
      recordCommunitySuccess();
    },
    onError: () => captureSiteEvent("player_lookup_failed", { game }),
  });
  const connectMutation = useMutation({
    mutationFn: async () => {
      if (!preview) throw new Error("Check the player tag before saving it.");
      await auth.saveProfile({
        game,
        tag: preview.data.playerTag,
        name: preview.data.display.name,
      });
      return preview.data.playerTag;
    },
    onSuccess: (playerTag) => {
      captureSiteEvent("profile_save_succeeded", { game });
      navigateToApplication(gameDestinationHref(game, playerTag, window.location.origin));
    },
    onError: () => captureSiteEvent("profile_save_failed", { game }),
  });

  function submitPreview(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tag || validation) return;
    captureSiteEvent("player_lookup_submitted", { game });
    previewMutation.mutate();
  }

  if (preview) {
    const { display, playerTag } = preview.data;
    return (
      <div className="hub-stack">
        <div data-game={game}>
          <PlayerHeader
            compact
            headingLevel={2}
            name={display.name}
            tag={`#${playerTag.replace(/^#/, "")}`}
            avatar={display.avatarUrl ?? gameIcons[game]}
            game={game}
            group={display.affiliation ? { name: display.affiliation.name } : undefined}
            badges={<Badge tone="positive"><CheckCircle2 aria-hidden className="hub-badge-icon" />Profile found</Badge>}
            stats={display.headline ? [{ label: display.headline.label, value: display.headline.value.toLocaleString() }] : []}
          />
        </div>
        {connectMutation.isError ? <PageStatus tone="error">{errorMessage(connectMutation.error)}</PageStatus> : null}
        <div className="hub-actions">
          <Button icon={<ArrowLeft />} onClick={() => { setPreview(null); previewMutation.reset(); connectMutation.reset(); }}>Use another tag</Button>
          <Button
            variant="primary"
            iconEnd={<ArrowRight />}
            onClick={() => { captureSiteEvent("profile_save_submitted", { game }); connectMutation.mutate(); }}
            disabled={connectMutation.isPending}
          >
            {connectMutation.isPending ? "Saving…" : `Save & launch ${gameName(game)}`}
          </Button>
          <Button variant="ghost" href={gameHref(game, playerTag)}>View without saving</Button>
        </div>
      </div>
    );
  }

  return (
    <form className="hub-stack" onSubmit={submitPreview} noValidate>
      <label htmlFor="player-tag" className="sc-eyebrow">{gameName(game)} player tag</label>
      <div className="hub-field">
        <Input
          id="player-tag"
          value={tag}
          onChange={(event) => { setTag(event.target.value); previewMutation.reset(); }}
          placeholder="#2PPGL9YL"
          autoCapitalize="characters"
          autoComplete="off"
          aria-describedby={validation ? "tag-help tag-error" : "tag-help"}
          aria-invalid={Boolean(validation)}
        />
        <Button type="submit" variant="primary" iconEnd={<Search />} disabled={!tag || Boolean(validation) || previewMutation.isPending}>
          {previewMutation.isPending ? "Checking…" : "Check tag"}
        </Button>
      </div>
      <p id="tag-help" className="sc-caption">Enter the player tag from the in-game profile. Spaces and a leading # are accepted.</p>
      {validation ? <p id="tag-error" className="hub-error-text">{validation}</p> : null}
      {previewMutation.isError ? <PageStatus tone="error">{errorMessage(previewMutation.error)}</PageStatus> : null}
    </form>
  );
}
