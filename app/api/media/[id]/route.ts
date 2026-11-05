import { endpoint, databaseError } from "@/lib/http";
import { db } from "@/lib/db";
import { uuid } from "@/lib/validation";
import { AppError } from "@/lib/auth";
import { BUCKET } from "@/lib/runs";
export function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return endpoint(request, async () => {
    const id = uuid.parse((await context.params).id);
    const row = await db()
      .from("prompt_chain_media")
      .select("storage_path")
      .eq("id", id)
      .maybeSingle();
    databaseError(row.error);
    if (!row.data) throw new AppError("Media not found.", 404);
    const file = await db()
      .storage.from(BUCKET)
      .download(row.data.storage_path);
    if (file.error || !file.data) throw new AppError("Media unavailable.", 503);
    return new Response(file.data, {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `${new URL(request.url).searchParams.has("download") ? "attachment" : "inline"}; filename="checked-${id}.webp"`,
      },
    });
  });
}
