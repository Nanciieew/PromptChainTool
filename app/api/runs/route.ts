import { z } from "zod";
import { endpoint, json } from "@/lib/http";
import { listRuns } from "@/lib/runs";
export function GET(request: Request) {
  return endpoint(request, async () => {
    const params = new URL(request.url).searchParams;
    return json(
      await listRuns(
        params.get("chain") ?? undefined,
        z.coerce
          .number()
          .int()
          .min(0)
          .max(10000)
          .parse(params.get("page") ?? 0),
      ),
    );
  });
}
