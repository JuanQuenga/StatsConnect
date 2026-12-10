import { createFileRoute } from "@tanstack/react-router";
import PlayerPage from "@/features/players/PlayerPage";

export const Route = createFileRoute("/players/$tag")({ component: PlayerPage });
