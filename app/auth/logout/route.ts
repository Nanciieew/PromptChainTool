import { NextResponse } from "next/server";
import { authClient } from "@/lib/auth";
export async function POST(request: Request) {
  const origin = new URL(request.url).origin;
  if (request.headers.get("origin") !== origin)
    return new Response("Invalid origin", { status: 403 });
  await (await authClient()).auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL("/login", origin), 303);
}
