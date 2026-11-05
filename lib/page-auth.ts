import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireAdmin, AppError } from "./auth";

// Pages and layouts render concurrently. Each page redirects ordinary
// authentication failures itself instead of throwing a render error.
export async function requirePageAdmin() {
  try {
    return await requireAdmin();
  } catch (error) {
    if (error instanceof AppError && [401, 403].includes(error.status)) {
      const next = (await headers()).get("x-chain-path") ?? "/chains";
      redirect(
        `/login?${new URLSearchParams({ next, ...(error.status === 403 ? { error: "access_denied" } : {}) })}`,
      );
    }
    throw error;
  }
}
