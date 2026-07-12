import React from "react";

export interface TypographyProps extends React.HTMLAttributes<HTMLElement> {
  variant?: "h1" | "h2" | "h3" | "body" | "muted" | "small";
  as?: React.ElementType;
  children: React.ReactNode;
}

export function Typography({
  variant = "body",
  as,
  className = "",
  children,
  ...props
}: TypographyProps) {
  // Map semantic variants to semantic HTML tags if 'as' is not provided.
  const Component = as || (
    variant === "h1" ? "h1" :
    variant === "h2" ? "h2" :
    variant === "h3" ? "h3" :
    variant === "small" ? "small" :
    "p"
  );

  // We rely on standard h1, h2, h3, p styles in index.css for the base typography.
  // We can add utility classes for muted or small variants.
  const classes = [];
  if (variant === "muted") classes.push("v3-text-muted");
  if (variant === "small") classes.push("v3-text-small");
  
  if (className) classes.push(className);

  return (
    <Component className={classes.join(" ").trim() || undefined} {...props}>
      {children}
    </Component>
  );
}
