import { createFileRoute } from "@tanstack/react-router";
import CardPage from "@/features/cards/CardPage";

export const Route = createFileRoute("/cards/$slug")({ component: CardPage });
