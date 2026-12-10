import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { ReactNode } from "react";
import { cx } from "../lib/cx.ts";

/**
 * Base UI dialog: focus moves into the popup, is trapped there, Escape and the
 * backdrop close it, and focus returns to the trigger.
 */
export const Dialog = DialogPrimitive.Root;

export function DialogTrigger({ className, ...props }: DialogPrimitive.Trigger.Props & { className?: string }) {
  return <DialogPrimitive.Trigger className={className} {...props} />;
}

export const DialogClose = DialogPrimitive.Close;

export type DialogContentProps = Omit<DialogPrimitive.Popup.Props, "title" | "className"> & {
  title: ReactNode;
  description?: ReactNode;
  /** Right-aligned action row. */
  footer?: ReactNode;
  /** Accessible label of the close button. Default "Close". */
  closeLabel?: string;
  /** `md` 440px, `lg` 640px. */
  size?: "md" | "lg";
  className?: string;
  children?: ReactNode;
};

export function DialogContent({ title, description, footer, closeLabel = "Close", size = "md", className, children, ...props }: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop className="sc-dialog__backdrop" />
      <DialogPrimitive.Popup className={cx("sc-dialog", `sc-dialog--${size}`, className)} {...props}>
        <div className="sc-dialog__header">
          <DialogPrimitive.Title className="sc-dialog__title">{title}</DialogPrimitive.Title>
          <DialogPrimitive.Close className="sc-btn sc-btn--ghost sc-btn--icon-sm" aria-label={closeLabel}>
            <span aria-hidden="true">✕</span>
          </DialogPrimitive.Close>
        </div>
        {description ? <DialogPrimitive.Description className="sc-dialog__description">{description}</DialogPrimitive.Description> : null}
        {children ? <div className="sc-dialog__body">{children}</div> : null}
        {footer ? <div className="sc-dialog__footer">{footer}</div> : null}
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}
