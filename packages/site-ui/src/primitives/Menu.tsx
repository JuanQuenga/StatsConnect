import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import type { ReactNode } from "react";
import { cx } from "../lib/cx.ts";

/**
 * Base UI menu: `role="menu"`, arrow-key navigation, typeahead, Escape closes
 * and returns focus to the trigger. Floating layer: bg-3, line-2, shadow.
 */
export const Menu = MenuPrimitive.Root;

export function MenuTrigger({ className, ...props }: MenuPrimitive.Trigger.Props & { className?: string }) {
  return <MenuPrimitive.Trigger className={className} {...props} />;
}

export type MenuContentProps = Omit<MenuPrimitive.Popup.Props, "className"> &
  Pick<MenuPrimitive.Positioner.Props, "align" | "side" | "sideOffset"> & { className?: string };

export function MenuContent({ align = "start", side = "bottom", sideOffset = 6, className, ...props }: MenuContentProps) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner className="sc-popover-positioner" align={align} side={side} sideOffset={sideOffset}>
        <MenuPrimitive.Popup className={cx("sc-menu", className)} {...props} />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

export function MenuItem({ className, tone, ...props }: MenuPrimitive.Item.Props & { className?: string; tone?: "default" | "danger" }) {
  return <MenuPrimitive.Item className={cx("sc-menu__item", tone === "danger" && "sc-menu__item--danger", className)} {...props} />;
}

/** A menu item that is a link (`href`). Uses a plain anchor; for router links pass `render`. */
export function MenuLinkItem({ className, ...props }: MenuPrimitive.LinkItem.Props & { className?: string }) {
  return <MenuPrimitive.LinkItem className={cx("sc-menu__item", className)} {...props} />;
}

export function MenuGroup({ label, children }: { label?: ReactNode; children: ReactNode }) {
  return (
    <MenuPrimitive.Group className="sc-menu__group">
      {label ? <MenuPrimitive.GroupLabel className="sc-menu__label">{label}</MenuPrimitive.GroupLabel> : null}
      {children}
    </MenuPrimitive.Group>
  );
}

export function MenuSeparator() {
  return <MenuPrimitive.Separator className="sc-menu__separator" />;
}

export const MenuRadioGroup = MenuPrimitive.RadioGroup;

export function MenuRadioItem({ className, children, ...props }: MenuPrimitive.RadioItem.Props & { className?: string }) {
  return (
    <MenuPrimitive.RadioItem className={cx("sc-menu__item sc-menu__item--check", className)} {...props}>
      <MenuPrimitive.RadioItemIndicator className="sc-menu__indicator" aria-hidden="true">●</MenuPrimitive.RadioItemIndicator>
      {children}
    </MenuPrimitive.RadioItem>
  );
}

export function MenuCheckboxItem({ className, children, ...props }: MenuPrimitive.CheckboxItem.Props & { className?: string }) {
  return (
    <MenuPrimitive.CheckboxItem className={cx("sc-menu__item sc-menu__item--check", className)} {...props}>
      <MenuPrimitive.CheckboxItemIndicator className="sc-menu__indicator" aria-hidden="true">✓</MenuPrimitive.CheckboxItemIndicator>
      {children}
    </MenuPrimitive.CheckboxItem>
  );
}
