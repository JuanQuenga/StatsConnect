import { createFileRoute } from "@tanstack/react-router";
import PlayersPage from "@/features/players/PlayerSearchPage";

export const Route = createFileRoute("/players/")({
  validateSearch: (search: Record<string, unknown>): { q?: string } => ({
    q: typeof search.q === "string" ? search.q : undefined,
  }),
  component: PlayersPage,
});
