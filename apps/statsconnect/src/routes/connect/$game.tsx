import { createFileRoute, notFound } from "@tanstack/react-router";
import { Card, CardBody, CardHeader, Page, PageHeader, SiteUiLink } from "@statsconnect/site-ui";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { ConnectTagForm } from "@/components/connect-tag-form";
import { gameName, isGameId, type GameId } from "@/lib/contracts";
import { gameHref } from "@/lib/hub-links";

export const Route = createFileRoute("/connect/$game")({
  beforeLoad: ({ params }) => {
    if (!isGameId(params.game)) throw notFound();
  },
  component: ConnectGamePage,
  head: ({ params }) => ({
    meta: [
      {
        title: `${isGameId(params.game) ? gameName(params.game) : "Connect"} · StatsConnect`,
      },
    ],
  }),
});

function tagSteps(game: GameId): string[] {
  return [`Open ${gameName(game)} and tap your profile`, "Copy the # tag under your player name", "Paste it here and check it"];
}

function ConnectGamePage() {
  const { game } = Route.useParams();
  // beforeLoad already turns unknown games into the shared not-found page;
  // repeating the guard here narrows the route param to GameId.
  if (!isGameId(game)) throw notFound();

  return (
    <Page className="hub-stack hub-stack--loose" as="div">
      <div className="hub-stack">
        <SiteUiLink href="/connect" className="sc-link-quiet hub-icon-link"><ArrowLeft aria-hidden />All games</SiteUiLink>
        <PageHeader
          eyebrow={`Connect ${gameName(game)}`}
          title="Find your player"
          description="Save your tag once and your stats open in one tap from the lobby. We’ll show you the profile before anything is saved."
        />
      </div>
      <div className="hub-split">
        <Card>
          <CardBody>
            <ConnectTagForm key={game} game={game} />
          </CardBody>
        </Card>
        <Card as="aside" data-game={game} className="hub-art-card" aria-label="Where to find your player tag">
          <div className="hub-art" aria-hidden="true" />
          <CardHeader eyebrow="Where to find your player tag" />
          <CardBody>
            <ol className="hub-steps">
              {tagSteps(game).map((step, index) => (
                <li key={step}><span className="sc-num">{index + 1}</span><div>{step}</div></li>
              ))}
            </ol>
          </CardBody>
        </Card>
      </div>
      <div className="hub-actions">
        <span className="sc-muted">Just looking around?</span>
        <SiteUiLink href={gameHref(game)} className="sc-link hub-icon-link">
          Open {gameName(game)} stats without saving<ArrowRight aria-hidden />
        </SiteUiLink>
      </div>
    </Page>
  );
}
