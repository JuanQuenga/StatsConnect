export const gallerySections = ["primitives", "patterns", "profile", "ranking", "landing", "hub", "frame"] as const;
export type GallerySection = (typeof gallerySections)[number];
