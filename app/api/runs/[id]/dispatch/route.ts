import { endpoint, json } from "@/lib/http";
import { dispatchRun, readRun } from "@/lib/runs";
export function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return endpoint(request, async () => {
    const run = await readRun((await context.params).id);
    await dispatchRun(run);
    return json(await readRun(run.id));
  });
}
