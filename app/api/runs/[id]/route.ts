import { endpoint, json } from "@/lib/http";
import { runDetails, cancelRun } from "@/lib/runs";
type Context = { params: Promise<{ id: string }> };
export function GET(request: Request, context: Context) {
  return endpoint(request, async () =>
    json(await runDetails((await context.params).id)),
  );
}
export function DELETE(request: Request, context: Context) {
  return endpoint(request, async () => {
    await cancelRun((await context.params).id);
    return json({ cancelled: true });
  });
}
