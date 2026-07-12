import React from "react";

export interface SurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "primary" | "secondary" | "hero";
  interactive?: boolean;
  padding?: "none" | "sm" | "md" | "lg" | "xl";
  children: React.ReactNode;
}

export function Surface({
  variant = "primary",
  interactive = false,
  padding = "md",
  className = "",
  children,
  ...props
}: SurfaceProps) {
  const classes = ["v3-surface"];
  if (variant === "hero") classes.push("v3-surface--hero");
  if (variant === "secondary") classes.push("v3-surface--secondary");
  if (interactive) classes.push("v3-surface--interactive");

  const paddingMap: Record<string, string> = {
    none: "0",
    sm: "var(--sp-4)", // 16px
    md: "var(--sp-5)", // 20px
    lg: "var(--sp-6)", // 24px
    xl: "var(--sp-8)", // 32px
  };

  const style = {
    padding: paddingMap[padding],
    ...props.style,
  };

  return (
    <div className={`${classes.join(" ")} ${className}`} style={style} {...props}>
      {children}
    </div>
  );
}
