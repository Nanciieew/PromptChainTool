import { z } from "zod";
import { boundedBody, endpoint, json } from "@/lib/http";
import { AppError } from "@/lib/auth";
import { createRun } from "@/lib/runs";
export function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return endpoint(request, async (admin) => {
    const bytes = await boundedBody(request, 2 * 1024 * 1024 + 65_536);
    let form: FormData;
    try {
      form = await new Response(bytes, {
        headers: { "Content-Type": request.headers.get("content-type") ?? "" },
      }).formData();
    } catch {
      throw new AppError("Choose an image to upload.");
    }
    const file = form.get("image");
    if (!(file instanceof File))
      throw new AppError("Choose an image to upload.");
    const revision = z.coerce
      .number()
      .int()
      .nonnegative()
      .parse(form.get("revision"));
    const direction = z
      .string()
      .max(2000)
      .parse(form.get("direction") ?? "");
    return json(
      await createRun(
        (await context.params).id,
        admin.id,
        revision,
        direction,
        file,
      ),
      202,
    );
  });
}
