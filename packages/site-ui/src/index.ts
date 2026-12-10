// @statsconnect/site-ui: Network Shell primitives, patterns and page templates.
// Import the stylesheet once per app: `import "@statsconnect/site-ui/styles.css";`

export * from "./lib/index.ts";
export { DefaultLink, isExternalHref, SiteUiLink, SiteUiLinkProvider, type SiteUiLinkComponent, type SiteUiLinkProps } from "./lib/link.tsx";

// Primitives
export { Badge, type BadgeProps, type BadgeTone } from "./primitives/Badge.tsx";
export { Button, buttonClassName, type ButtonProps, type ButtonSize, type ButtonVariant } from "./primitives/Button.tsx";
export { Card, CardBody, CardFooter, CardHeader, LinkCard, type CardHeaderProps, type CardProps, type LinkCardProps } from "./primitives/Card.tsx";
export { DataTable, type DataTableColumn, type DataTableProps } from "./primitives/DataTable.tsx";
export { Dialog, DialogClose, DialogContent, DialogTrigger, type DialogContentProps } from "./primitives/Dialog.tsx";
export { EmptyState, type EmptyStateProps } from "./primitives/EmptyState.tsx";
export { Avatar, Entity, EntityChip, RankCell, type AvatarProps, type EntityChipProps, type EntityIcon, type EntityProps } from "./primitives/Entity.tsx";
export { Input, type InputProps } from "./primitives/Input.tsx";
export {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuItem,
  MenuLinkItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
  type MenuContentProps,
} from "./primitives/Menu.tsx";
export { Notice, type NoticeProps, type NoticeTone } from "./primitives/Notice.tsx";
export { RateBar, type RateBarProps } from "./primitives/RateBar.tsx";
export { Select, type SelectOption, type SelectProps } from "./primitives/Select.tsx";
export { Separator } from "./primitives/Separator.tsx";
export { Skeleton, SkeletonText, type SkeletonProps } from "./primitives/Skeleton.tsx";
export { Sparkline, type SparklineProps } from "./primitives/Sparkline.tsx";
export { SponsorSlot, type SponsorSlotProps, type SponsorSlotVariant } from "./primitives/SponsorSlot.tsx";
export { StatCard, StatGrid, type StatCardProps, type StatDelta } from "./primitives/StatCard.tsx";
export { TabNav, Tabs, TabsList, TabsPanel, TabsTab, type TabNavItem } from "./primitives/Tabs.tsx";

// Patterns
export { FilterBar, type FilterBarProps } from "./patterns/FilterBar.tsx";
export { GameHero, type GameHeroArtSource, type GameHeroProps, type HeroRecent, type SearchContext } from "./patterns/GameHero.tsx";
export { HeroNews, type HeroNewsProps, type NewsArticle } from "./patterns/HeroNews.tsx";
export { LeaderboardTable, type LeaderboardColumn, type LeaderboardMetric, type LeaderboardTableProps } from "./patterns/LeaderboardTable.tsx";
export { entityNamesFor, PlayerHeader, type EntityNames, type PlayerHeaderGroup, type PlayerHeaderProps } from "./patterns/PlayerHeader.tsx";
export { MetaTierList, TierList, type TierItem, type TierListProps } from "./patterns/TierList.tsx";

// Templates
export { GameLanding, type ExploreLink, type GameLandingProps } from "./templates/GameLanding.tsx";
export { GameTileGrid, HubHome, type GameTileGridProps, type HubGameTile, type HubHomeProps, type HubTrackedProfile } from "./templates/HubHome.tsx";
export { ProfilePage, type ProfilePageProps } from "./templates/ProfilePage.tsx";
export { RankingPage, type RankingPageProps } from "./templates/RankingPage.tsx";
export { Page, PageHeader, SectionHeader, SiteFrame, type PageHeaderProps, type SiteFrameProps } from "./templates/SiteFrame.tsx";
