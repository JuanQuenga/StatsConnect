import { useQuery as useAsyncQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useAction } from "convex/react";
import { PageError, PageLoading, PageSetup } from "@/components/network/PageStates";
import { clanManagementDashboardQuery, observeClanManagementAction } from "@/lib/clanManagement";
import { errorMessage, isConvexConfigured } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import { useConvexOneShot } from "@/lib/useConvexOneShot";
import { ClanManagementDashboard, ObservationCard } from "./ClanManagementDashboard";
import { ClanSubPage } from "./ClanSubPage";

export default function ClanManagePage() {
  const params = useParams({ strict: false }) as { tag?: string };
  const tag = params.tag ?? "";
  if (!isConvexConfigured) return <PageSetup feature="clan management observations" />;
  if (!tag) return <PageError message="A clan tag is required for the management view." />;
  return <LiveClanManagement tag={tag.replace(/^#/, "").toUpperCase()} />;
}

function LiveClanManagement({ tag }: { tag: string }) {
  const queryClient = useQueryClient();
  const observe = useAction(observeClanManagementAction);
  const observation = useAsyncQuery({
    queryKey: ["clan-management-observation", tag],
    queryFn: async () => {
      const result = await observe({ tag });
      await queryClient.invalidateQueries({ queryKey: ["convex-oneshot"] });
      return result;
    },
    retry: false,
    staleTime: 5 * 60 * 1_000,
  });
  const dashboard = useConvexOneShot(clanManagementDashboardQuery, { tag }, { staleTime: 30_000 });

  useDocumentHead(dashboard ? { title: `${dashboard.clan.name ?? `#${tag}`} Management | StatsConnect · Clash Royale statistics` } : {});

  if (dashboard === undefined && observation.isPending) return <PageLoading label="clan management baseline" />;
  if (observation.error && !dashboard) return <PageError message={errorMessage(observation.error)} />;
  if (dashboard === undefined || dashboard === null) return <PageLoading label="first roster observation" />;

  const onObserve = () => { void observation.refetch(); };
  return (
    <ClanSubPage
      tag={tag}
      active="manage"
      fallbackName={dashboard.clan.name ?? undefined}
    >
      <ClanManagementDashboard data={dashboard} observationCard={<ObservationCard data={dashboard} observing={observation.isFetching} onObserve={onObserve} />} />
    </ClanSubPage>
  );
}
