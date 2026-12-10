import { createFileRoute } from "@tanstack/react-router";
import MetaPage from "@/features/meta/MetaPage";

export const Route = createFileRoute("/meta")({ component: MetaPage });
