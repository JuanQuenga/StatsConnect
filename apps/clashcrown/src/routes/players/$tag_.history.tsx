import { createFileRoute } from "@tanstack/react-router";
import PlayerHistoryPage from "@/features/players/PlayerHistoryPage";

export const Route = createFileRoute("/players/$tag_/history")({ component: PlayerHistoryPage });
