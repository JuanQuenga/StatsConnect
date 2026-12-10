import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { bem, cx } from "../lib/cx.ts";

export type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  /** Leading icon (decorative). */
  icon?: ReactNode;
  /** Trailing slot: a keyboard hint, a clear button. */
  end?: ReactNode;
  /** `md` 36px, `sm` 28px. */
  size?: "md" | "sm";
  /** Class on the wrapper. */
  className?: string;
  inputClassName?: string;
};

/** bg-2 field with a line-2 border and an accent focus ring. Label it with `aria-label` or a `<label htmlFor>`. */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ icon, end, size = "md", className, inputClassName, ...props }, ref) {
  return (
    <span className={cx(bem("sc-input", { sm: size === "sm", "has-icon": Boolean(icon) }), className)}>
      {icon ? <span className="sc-input__icon" aria-hidden="true">{icon}</span> : null}
      <input ref={ref} className={cx("sc-input__field", inputClassName)} {...props} />
      {end ? <span className="sc-input__end">{end}</span> : null}
    </span>
  );
});
