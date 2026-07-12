import React from "react";
import { User } from "lucide-react";

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: "sm" | "md" | "lg";
  src?: string;
  fallback?: React.ReactNode;
}

export function Avatar({
  size = "md",
  src,
  fallback,
  className = "",
  ...props
}: AvatarProps) {
  const classes = ["v3-avatar", `v3-avatar--${size}`];

  return (
    <div className={`${classes.join(" ")} ${className}`} {...props}>
      {src ? (
        <img src={src} alt="Avatar" style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} />
      ) : fallback ? (
        fallback
      ) : (
        <User size={size === "sm" ? 14 : size === "lg" ? 32 : 20} />
      )}
    </div>
  );
}
