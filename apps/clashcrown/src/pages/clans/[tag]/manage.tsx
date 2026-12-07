import { useQuery as useAsyncQuery, useQueryClient } from "@tanstack/react-query";
import { useAction } from "convex/react";
import { useConvexOneShot } from "@/lib/useConvexOneShot";
import { useParams } from "@tanstack/react-router";
import Head from "@/components/Head";
import { ClanManagementDashboard } from "@/components/clans/ClanManagementDashboard";
import { ErrorState, LoadingState, SetupState } from "@/components/portfolio/AsyncState";
import { Layout } from "@/components/portfolio/Layout";
import { errorMessage, isConvexConfigured } from "@/lib/convex";
import { clanManagementDashboardQuery, observeClanManagementAction } from "@/lib/clanManagement";

export default function ClanManagePage() {
  const params = useParams({ strict: false }) as { tag?: string };
  const tag = params.tag ?? "";

  if (!isConvexConfigured) {
    return <Layout><SetupState feature="clan management observations" /></Layout>;
  }
  if (!tag) {
    return <Layout><ErrorState message="A clan tag is required for the management view." /></Layout>;
  }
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
    staleTime: 5 * 60 * 1_000
  });
  const dashboard = useConvexOneShot(clanManagementDashboardQuery, { tag }, { staleTime: 30_000 });

  if (dashboard === undefined && observation.isPending) {
    return <Layout><LoadingState label="clan management baseline" /></Layout>;
  }
  if (observation.error && !dashboard) {
    return <Layout><ErrorState message={errorMessage(observation.error)} /></Layout>;
  }
  if (dashboard === undefined || dashboard === null) {
    return <Layout><LoadingState label="first roster observation" /></Layout>;
  }

  return (
    <Layout>
      <Head><title>{`${dashboard.clan.name ?? `#${tag}`} Management | StatsConnect · Clash Royale statistics`}</title></Head>
      <div className="profile-page management-page">
        <ClanManagementDashboard
          data={dashboard}
          observing={observation.isFetching}
          onObserve={() => { void observation.refetch(); }}
        />
      </div>
    </Layout>
  );
}
