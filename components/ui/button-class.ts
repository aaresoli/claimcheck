import { cn } from "@/lib/cn";

export type Variant = "primary" | "secondary" | "ghost" | "danger";
export type Size = "sm" | "md";

// Colors transition, the focus outline does not: it appears at once, in the accent. A press sinks the button by a pixel
// (motion that answers an action). Disabled buttons are never dimmed with opacity (that takes their text below 4.5:1);
// they turn into a quiet well with muted text, still legible.
const base =
  "inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-[color,background-color,border-color,translate] duration-150 whitespace-nowrap not-disabled:active:translate-y-px disabled:cursor-not-allowed";
const disabledLook = "disabled:border-line disabled:bg-canvas disabled:text-muted";
const variants: Record<Variant, string> = {
  primary: cn("border border-accent bg-accent text-white not-disabled:hover:border-ink not-disabled:hover:bg-ink", disabledLook),
  secondary: cn("border border-line-strong bg-paper text-ink not-disabled:hover:border-ink-soft not-disabled:hover:bg-canvas", disabledLook),
  ghost: "text-ink-soft not-disabled:hover:bg-canvas not-disabled:hover:text-ink disabled:text-muted",
  danger: cn("border border-escalate bg-escalate text-white not-disabled:hover:bg-escalate/90", disabledLook),
};
// Small buttons keep their desktop height; below `sm` they grow to a 40px tap target.
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-sm max-sm:h-auto max-sm:min-h-10 max-sm:py-1.5 max-sm:whitespace-normal",
  md: "h-10 px-4 text-[0.9375rem]",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}
