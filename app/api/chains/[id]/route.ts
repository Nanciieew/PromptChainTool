import { z } from "zod";
import { body, endpoint, json } from "@/lib/http";
import { readChain, saveChain, deleteChain } from "@/lib/chains";
import { saveSchema } from "@/lib/validation";
type Context = { params: Promise<{ id: string }> };
export function GET(request: Request, context: Context) {
  return endpoint(request, async () =>
    json(await readChain((await context.params).id)),
  );
}
export function PUT(request: Request, context: Context) {
  return endpoint(request, async () => {
    const input = saveSchema.parse(await body(request));
    return json(
      await saveChain(
        (await context.params).id,
        input.revision,
        input.document,
      ),
    );
  });
}
export function DELETE(request: Request, context: Context) {
  return endpoint(request, async () => {
    const input = z
      .object({ revision: z.number().int().nonnegative() })
      .parse(await body(request));
    await deleteChain((await context.params).id, input.revision);
    return json({ deleted: true });
  });
}
