import React from "react";
import { redirect } from "next/navigation";
import { AppProvider } from "@/components/AppProvider";
import { AppShell } from "@/components/layout/AppShell";
import { getSessionStaff } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export default async function InternalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionStaff();
  if (!user) {
    redirect("/login");
  }

  return (
    <AppProvider>
      <AppShell>{children}</AppShell>
    </AppProvider>
  );
}
