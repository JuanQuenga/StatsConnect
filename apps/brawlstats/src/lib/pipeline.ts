import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";

export type PipelineStatus = {
  now: number;
  counters: Array<{ name: string; value: number; updatedAt: number }>;
  targets: { total: number; due: number; expiring: number; capped: boolean };
  battlesLast24Hours: { count: number; capped: boolean };
  apiCallsLastHour: {
    total: number;
    failures: number;
    rateLimited: number;
    serverErrors: number;
    capped: boolean;
    windowStartedAt: number;
  };
  controls: {
    crawlerEnabled: boolean;
    publicUpstreamEnabled: boolean;
    crawlHourlyLimit: number;
    publicHourlyLimit: number;
    crawlReserved: number;
    publicReserved: number;
  };
  recentRuns: Array<{
    id: string;
    job: string;
    startedAt: number;
    finishedAt?: number;
    ok: boolean;
    note?: string;
    discovered?: number;
    fetched?: number;
    battles?: number;
    failures?: number;
  }>;
};

const pipelineStatusQuery = makeFunctionReference<
  "query",
  { now: number },
  PipelineStatus
>("brawl/pipeline:pipelineStatus");

const clients = new Map<string, ConvexHttpClient>();

function clientFor(deploymentUrl: string): ConvexHttpClient {
  let client = clients.get(deploymentUrl);
  if (!client) {
    client = new ConvexHttpClient(deploymentUrl);
    clients.set(deploymentUrl, client);
  }
  return client;
}

export async function fetchPipelineStatus(): Promise<PipelineStatus> {
  const configured = import.meta.env.VITE_CONVEX_URL || import.meta.env.VITE_CONVEX_SITE_URL || "";
  const deploymentUrl = configured.replace(".convex.site", ".convex.cloud").replace(/\/$/, "");
  if (!deploymentUrl) {
    throw new Error("Set VITE_CONVEX_URL to view crawler health.");
  }

  return await clientFor(deploymentUrl).query(pipelineStatusQuery, { now: Date.now() });
}
