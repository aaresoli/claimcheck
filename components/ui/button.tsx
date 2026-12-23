import Link from "next/link";
import type { ComponentProps } from "react";
import { buttonClass, type Size, type Variant } from "./button-class";

export { buttonClass };

/** `busy`: the button's action is running; a small turning mark sits before the label (which should say what is happening). */
export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  busy,
  children,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size; busy?: boolean }) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} aria-busy={busy || undefined} {...props}>
      {busy && <span aria-hidden className="busy-mark" />}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}
