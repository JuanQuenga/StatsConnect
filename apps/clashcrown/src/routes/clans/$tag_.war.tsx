import { createFileRoute } from "@tanstack/react-router";
import ClanWarPage from "@/features/clans/ClanWarPage";

export const Route = createFileRoute("/clans/$tag_/war")({ component: ClanWarPage });
