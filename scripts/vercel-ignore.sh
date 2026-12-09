#!/usr/bin/env sh
# Vercel Ignored Build Step.
# Exit 0 to skip the build; exit 1 to proceed with the build.
# Always fails open (exit 1) when git state or VERCEL_GIT_PREVIOUS_SHA is
# missing, unreachable (e.g., shallow clone or force-push), or equals HEAD.

if [ "${FORCE_CONVEX_DEPLOY:-}" = "1" ]; then
  exit 1
fi

base="${VERCEL_GIT_PREVIOUS_SHA:-}"
if [ -z "$base" ]; then
  exit 1
fi

case "$base" in
  -*) exit 1 ;;
esac

head_sha="$(git rev-parse --verify HEAD 2>/dev/null)" || exit 1
base_sha="$(git rev-parse --verify "${base}^{commit}" 2>/dev/null)" || exit 1

if [ "$base_sha" = "$head_sha" ]; then
  exit 1
fi

if git diff --quiet "$base_sha" "$head_sha" -- . ':!docs/**' ':!apps/ios/**' ':!*.md' 2>/dev/null; then
  exit 0
fi

exit 1
