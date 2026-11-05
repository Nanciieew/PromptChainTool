import "server-only";
import { ZodError } from "zod";
import { AppError, requireAdmin } from "./auth";
export function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
export async function endpoint(
  request: Request,
  work: (admin: { id: string; email: string }) => Promise<Response>,
  authorize = requireAdmin,
) {
  try {
    const admin = await authorize();
    if (
      !["GET", "HEAD"].includes(request.method) &&
      request.headers.get("origin") !== new URL(request.url).origin
    )
      throw new AppError("Invalid request origin.", 403);
    return await work(admin);
  } catch (error) {
    if (error instanceof AppError)
      return json({ error: error.message }, error.status);
    if (error instanceof ZodError)
      return json({ error: error.issues[0]?.message ?? "Invalid input." }, 400);
    console.error(
      "Prompt chain request failed",
      error instanceof Error ? error.name : "UnknownError",
    );
    return json(
      { error: "The operation failed. Check configuration and try again." },
      503,
    );
  }
}
export async function boundedBody(
  request: Request,
  limit = 700_000,
): Promise<ArrayBuffer> {
  const reader = request.body?.getReader();
  if (!reader) throw new AppError("A request body is required.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        throw new AppError("The request is too large.", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const buffer = Buffer.concat(chunks);
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  ) as ArrayBuffer;
}
export async function body(request: Request): Promise<unknown> {
  try {
    return JSON.parse(new TextDecoder().decode(await boundedBody(request)));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("Enter valid JSON.");
  }
}
export function databaseError(
  error: { message: string; code?: string } | null,
) {
  if (!error) return;
  if (error.message.includes("REVISION_CONFLICT"))
    throw new AppError(
      "This chain changed in another session. Reload before saving.",
      409,
    );
  if (error.message.includes("PROTECTED_CHAIN"))
    throw new AppError(
      "Built-in chains cannot be deleted. Their steps can be edited directly.",
      403,
    );
  if (error.message.includes("NOT_FOUND"))
    throw new AppError("Chain not found.", 404);
  if (error.message.includes("RUN_LIMIT"))
    throw new AppError(
      "You already have a run in progress. Wait for it to finish.",
      409,
    );
  if (error.message.includes("RUN_STOPPED"))
    throw new AppError("This run has already stopped.", 409);
  if (error.message.includes("INVALID_MODELS"))
    throw new AppError("Choose an enabled Gemini model for each step.", 400);
  if (error.code === "23505")
    throw new AppError("That name or record already exists.", 409);
  throw new AppError(
    "Database operation failed. Verify that the tool migration has been applied.",
    503,
  );
}
