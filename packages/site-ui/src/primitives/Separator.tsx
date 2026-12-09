import { Separator as SeparatorPrimitive } from "@base-ui/react/separator";
import { cx } from "../lib/cx.ts";

/** A line-1 hairline (`role="separator"`). */
export function Separator({ orientation = "horizontal", className }: { orientation?: "horizontal" | "vertical"; className?: string }) {
  return <SeparatorPrimitive orientation={orientation} className={cx("sc-separator", `sc-separator--${orientation}`, className)} />;
}
