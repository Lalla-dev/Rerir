import React from "react";

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="v3-dashboard">
      {children}
    </div>
  );
}

DashboardLayout.Header = function DashboardHeader({ children }: { children: React.ReactNode }) {
  return <div className="v3-dashboard__header">{children}</div>;
};

DashboardLayout.Content = function DashboardContent({ children }: { children: React.ReactNode }) {
  return <div>{children}</div>;
};
