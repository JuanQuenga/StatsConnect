import { createFileRoute } from "@tanstack/react-router";
import BetaPage from "@/features/beta/BetaPage";

export const Route = createFileRoute("/beta")({ component: BetaPage });
