import React from "react";

export interface ChipProps extends React.HTMLAttributes<HTMLDivElement> {
  icon?: React.ReactNode;
  children: React.ReactNode;
}

export function Chip({
  icon,
  className = "",
  children,
  ...props
}: ChipProps) {
  return (
    <div className={`v3-chip ${className}`} {...props}>
      {icon && icon}
      {children}
    </div>
  );
}
