import { createFileRoute } from "@tanstack/react-router";
import ClanManagePage from "@/features/clans/ClanManagePage";

export const Route = createFileRoute("/clans/$tag_/manage")({ component: ClanManagePage });
