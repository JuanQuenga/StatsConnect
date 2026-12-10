// The Network Shell gallery exists only in development. In a production build
// `import.meta.env.DEV` is false, so the lazy import below is dead code and the
// gallery module and its sample images are not emitted; the route renders the
// not-found page instead.
import { createFileRoute } from "@tanstack/react-router";
import { gameIds, type GameId } from "@statsconnect/site-theme/games";
import { lazy, Suspense } from "react";
import { NotFoundPage } from "@/components/NotFoundPage";
import { gallerySections, type GallerySection } from "@/dev/gallery-sections";

const Gallery = import.meta.env.DEV ? lazy(() => import("@/dev/gallery")) : null;

type GallerySearch = { game?: GameId; only?: GallerySection };

export const Route = createFileRoute("/dev/ui")({
  validateSearch: (search: Record<string, unknown>): GallerySearch => ({
    game: (gameIds as readonly unknown[]).includes(search.game) ? (search.game as GameId) : undefined,
    only: (gallerySections as readonly unknown[]).includes(search.only) ? (search.only as GallerySection) : undefined,
  }),
  head: () => ({
    meta: import.meta.env.DEV
      ? [{ title: "Network Shell gallery · StatsConnect" }, { name: "robots", content: "noindex, nofollow" }]
      : [{ title: "Page not found · StatsConnect" }],
  }),
  component: DevGallery,
});

function DevGallery() {
  if (!Gallery) return <NotFoundPage />;
  return (
    <Suspense fallback={null}>
      <Gallery />
    </Suspense>
  );
}
