import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authClient, requireAdmin, AppError } from "@/lib/auth";
import { safeReturnPath } from "@/lib/validation";
export async function GET(request: Request) {
  const url = new URL(request.url),
    auth = await authClient(),
    jar = await cookies();
  const next = safeReturnPath(jar.get("chain_return")?.value ?? null);
  jar.delete("chain_return");
  const code = url.searchParams.get("code");
  let failure = "oauth";
  if (code && !url.searchParams.has("error")) {
    const { error } = await auth.auth.exchangeCodeForSession(code);
    if (!error) {
      try {
        await requireAdmin();
        return NextResponse.redirect(new URL(next, url.origin));
      } catch (error) {
        failure =
          error instanceof AppError && error.status === 403
            ? "access_denied"
            : "verification";
      }
    }
  }
  await auth.auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL(`/login?error=${failure}`, url.origin));
}
