import { createFileRoute } from "@tanstack/react-router";
import ClanPage from "@/features/clans/ClanPage";

export const Route = createFileRoute("/clans/$tag")({ component: ClanPage });
