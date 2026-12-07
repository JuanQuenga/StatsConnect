import { useQuery } from "@tanstack/react-query";
import { useConvex } from "convex/react";
import {
  getFunctionName,
  type FunctionArgs,
  type FunctionReference,
  type FunctionReturnType,
} from "convex/server";

export type OneShotOptions = {
  staleTime?: number;
  gcTime?: number;
};

/**
 * Fetches a Convex query once via TanStack Query instead of maintaining a
 * reactive WebSocket subscription. Drop-in replacement for `convex/react`'s
 * `useQuery` for public analytics, leaderboards, and directories.
 */
export function useConvexOneShot<Query extends FunctionReference<"query">>(
  query: Query,
  args: FunctionArgs<Query> | "skip",
  options?: OneShotOptions,
): FunctionReturnType<Query> | undefined {
  const convex = useConvex();
  const enabled = args !== "skip";
  const result = useQuery<FunctionReturnType<Query>>({
    queryKey: ["convex-oneshot", getFunctionName(query), enabled ? args : null] as const,
    queryFn: () => convex.query(query, args as FunctionArgs<Query>),
    enabled,
    staleTime: options?.staleTime ?? 5 * 60_000,
    gcTime: options?.gcTime ?? 30 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  return enabled ? result.data : undefined;
}
