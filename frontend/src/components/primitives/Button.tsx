import React from "react";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "ghost" | "danger" | "default";
  size?: "sm" | "md" | "lg";
  children: React.ReactNode;
}

export function Button({
  variant = "default",
  size = "md",
  className = "",
  children,
  ...props
}: ButtonProps) {
  const classes = ["btn"];
  
  if (variant === "primary") classes.push("btn-primary");
  if (variant === "ghost") classes.push("btn-ghost");
  if (variant === "danger") classes.push("btn-danger");
  // Default variant implies just "btn" with maybe standard styling if applicable, 
  // but in our index.css, standard btn gives a white button with border.

  // Could map size to specific class if we had them, e.g., btn-sm. 
  // We'll leave size out of classes for now since they aren't fully defined in index.css, 
  // but it's ready for expansion.
  if (size === "sm") classes.push("btn-sm");
  
  if (className) classes.push(className);

  return (
    <button className={classes.join(" ").trim()} {...props}>
      {children}
    </button>
  );
}
