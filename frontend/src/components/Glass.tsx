import type { ElementType, HTMLAttributes, ReactNode } from "react";
import "./Glass.css";

interface GlassProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  variant?: "panel" | "card" | "pill";
  interactive?: boolean;
  children: ReactNode;
}

export function Glass({
  as: Tag = "div",
  variant = "card",
  interactive = false,
  className = "",
  children,
  ...rest
}: GlassProps) {
  const classes = [
    "glass",
    `glass--${variant}`,
    interactive ? "glass--interactive" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <Tag className={classes} {...rest}>
      {children}
    </Tag>
  );
}
