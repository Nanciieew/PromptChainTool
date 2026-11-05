import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireAdmin, AppError } from "@/lib/auth";
import { authConfigured } from "@/lib/db";
import { Shell } from "@/components/shell";
export const dynamic = "force-dynamic";
export default async function ToolLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!authConfigured()) redirect("/login");
  let admin;
  try {
    admin = await requireAdmin();
  } catch (error) {
    const next = (await headers()).get("x-chain-path") ?? "/chains";
    if (error instanceof AppError && [401, 403].includes(error.status))
      redirect(
        `/login?${new URLSearchParams({ next, ...(error.status === 403 ? { error: "access_denied" } : {}) })}`,
      );
    throw error;
  }
  return <Shell email={admin.email}>{children}</Shell>;
}
