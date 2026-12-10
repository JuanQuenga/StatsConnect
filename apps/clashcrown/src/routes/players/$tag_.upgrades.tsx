import { createFileRoute } from "@tanstack/react-router";
import PlayerUpgradesPage from "@/features/players/PlayerUpgradesPage";

export const Route = createFileRoute("/players/$tag_/upgrades")({ component: PlayerUpgradesPage });
