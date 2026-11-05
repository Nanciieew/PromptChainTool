import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { googleSuperadmin } from "./validation";
import { db } from "./db";
export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export async function authClient() {
  const jar = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key)
    throw new AppError(
      "Sign-in is not configured. Add the Supabase settings in .env.local.",
      503,
    );
  return createServerClient(url, key, {
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    },
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        try {
          values.forEach(({ name, value, options }) =>
            jar.set(name, value, options),
          );
        } catch {
          /* Proxy refreshes cookies during page rendering. */
        }
      },
    },
  });
}
export async function requireAdmin() {
  const auth = await authClient();
  const {
    data: { user },
    error,
  } = await auth.auth.getUser();
  if (error || !user) throw new AppError("Sign in to continue.", 401);
  const permission = await auth
    .from("profiles")
    .select("is_superadmin")
    .eq("id", user.id)
    .maybeSingle();
  if (permission.error)
    throw new AppError("Unable to verify access. Please try again.", 503);
  if (!googleSuperadmin(user, permission.data?.is_superadmin))
    throw new AppError("This tool is available to superadmins only.", 403);
  return { id: user.id, email: user.email ?? "" };
}
export async function workerAdmin(userId: string) {
  const client = db();
  const {
    data: { user },
    error,
  } = await client.auth.admin.getUserById(userId);
  const permission = await client
    .from("profiles")
    .select("is_superadmin")
    .eq("id", userId)
    .maybeSingle();
  if (error || permission.error)
    throw new Error("Unable to verify the initiating administrator.");
  if (!user || !googleSuperadmin(user, permission.data?.is_superadmin))
    throw new AppError("Administrator access was revoked.", 403);
}
