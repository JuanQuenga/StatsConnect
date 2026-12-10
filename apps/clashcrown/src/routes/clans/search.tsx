import { createFileRoute } from "@tanstack/react-router";
import ClanSearchPage from "@/features/clans/ClanSearchPage";

export const Route = createFileRoute("/clans/search")({ component: ClanSearchPage });
