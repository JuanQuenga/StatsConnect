import { createFileRoute } from "@tanstack/react-router";
import LeaderboardsPage from "@/features/leaderboards/LeaderboardsPage";

export const Route = createFileRoute("/leaderboards")({ component: LeaderboardsPage });
