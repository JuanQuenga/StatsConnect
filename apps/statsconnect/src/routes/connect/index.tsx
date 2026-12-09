import { createFileRoute } from "@tanstack/react-router";
import { GameTileGrid, Page, PageHeader } from "@statsconnect/site-ui";
import { gameIcons } from "virtual:statsconnect-season-art";
import { games } from "@/lib/contracts";

export const Route = createFileRoute("/connect/")({
  component: ConnectPage,
  head: () => ({ meta: [{ title: "Connect a game · StatsConnect" }] }),
});

function ConnectPage() {
  return (
    <Page className="hub-stack hub-stack--loose">
      <PageHeader
        eyebrow="Connect"
        title="Choose a game"
        description="Add one player profile per game. You can replace or remove it later."
      />
      <GameTileGrid
        tiles={games.map((game) => ({
          game: game.id,
          label: game.name,
          href: `/connect/${game.id}`,
          icon: gameIcons[game.id],
          description: game.description,
        }))}
      />
    </Page>
  );
}
