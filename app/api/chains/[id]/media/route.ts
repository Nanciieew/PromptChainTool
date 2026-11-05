import { z } from "zod";
import { endpoint, json } from "@/lib/http";
import { listMedia } from "@/lib/runs";
export function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return endpoint(request, async () => {
    const page = z.coerce
      .number()
      .int()
      .min(0)
      .max(10000)
      .parse(new URL(request.url).searchParams.get("page") ?? 0);
    return json(await listMedia((await context.params).id, page));
  });
}
