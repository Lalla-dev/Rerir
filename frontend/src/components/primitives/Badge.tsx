import React from "react";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "brand" | "subtle";
  children: React.ReactNode;
}

export function Badge({
  variant = "brand",
  className = "",
  children,
  ...props
}: BadgeProps) {
  const classes = ["v3-badge", `v3-badge--${variant}`];
  
  return (
    <span className={`${classes.join(" ")} ${className}`} {...props}>
      {children}
    </span>
  );
}
