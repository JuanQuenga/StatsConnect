import { Select as SelectPrimitive } from "@base-ui/react/select";
import type { ReactNode } from "react";
import { bem, cx } from "../lib/cx.ts";

export type SelectOption<Value extends string = string> = { value: Value; label: ReactNode };

export type SelectProps<Value extends string = string> = {
  options: readonly SelectOption<Value>[];
  value?: Value | null;
  defaultValue?: Value | null;
  onValueChange?: (value: Value) => void;
  /** Accessible name. Shown as a prefix inside the trigger when `showLabel`. */
  label: string;
  showLabel?: boolean;
  placeholder?: ReactNode;
  /** `md` 36px, `sm` 28px (FilterBar). */
  size?: "md" | "sm";
  disabled?: boolean;
  name?: string;
  className?: string;
};

/**
 * Base UI select: a button trigger with `aria-haspopup="listbox"`, keyboard
 * selection and typeahead, popup on the floating layer.
 */
export function Select<Value extends string = string>({
  options,
  value,
  defaultValue,
  onValueChange,
  label,
  showLabel = true,
  placeholder,
  size = "md",
  disabled,
  name,
  className,
}: SelectProps<Value>) {
  const items = options.map((option) => ({ value: option.value, label: option.label }));
  return (
    <SelectPrimitive.Root<Value>
      items={items}
      value={value}
      defaultValue={defaultValue}
      onValueChange={(next) => {
        if (next !== null) onValueChange?.(next);
      }}
      disabled={disabled}
      name={name}
    >
      <SelectPrimitive.Trigger className={cx(bem("sc-select", { sm: size === "sm" }), className)} aria-label={label}>
        {showLabel ? <span className="sc-select__label" aria-hidden="true">{label}</span> : null}
        <SelectPrimitive.Value className="sc-select__value" placeholder={placeholder} />
        <SelectPrimitive.Icon className="sc-select__icon" aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m4 6 4 4 4-4" /></svg></SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Positioner className="sc-popover-positioner" sideOffset={6} alignItemWithTrigger={false}>
          <SelectPrimitive.Popup className="sc-menu sc-select__popup">
            {options.map((option) => (
              <SelectPrimitive.Item key={option.value} value={option.value} className="sc-menu__item sc-menu__item--check">
                <SelectPrimitive.ItemIndicator className="sc-menu__indicator" aria-hidden="true">✓</SelectPrimitive.ItemIndicator>
                <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
