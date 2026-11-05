import { cookies } from "next/headers";
import { authClient } from "@/lib/auth";
import { safeReturnPath } from "@/lib/validation";
import { NextResponse } from "next/server";
export async function POST(request: Request) {
  const origin = new URL(request.url).origin;
  if (request.headers.get("origin") !== origin)
    return new Response("Invalid origin", { status: 403 });
  const form = await request.formData();
  const jar = await cookies();
  jar.set(
    "chain_return",
    safeReturnPath(form.get("next")?.toString() ?? null),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    },
  );
  const auth = await authClient();
  const configuredOrigin = process.env.APP_URL
    ? new URL(process.env.APP_URL).origin
    : origin;
  const { data, error } = await auth.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${configuredOrigin}/auth/callback`,
      queryParams: { prompt: "select_account" },
    },
  });
  return NextResponse.redirect(
    error || !data.url ? new URL("/login?error=oauth", origin) : data.url,
    303,
  );
}
