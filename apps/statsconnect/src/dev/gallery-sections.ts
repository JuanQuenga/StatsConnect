export const gallerySections = ["primitives", "states", "patterns", "profile", "ranking", "landing", "hub", "frame"] as const;
export type GallerySection = (typeof gallerySections)[number];
