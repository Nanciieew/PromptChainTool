import { endpoint, json } from "@/lib/http";
import { copyChain } from "@/lib/chains";
export function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return endpoint(request, async () =>
    json(await copyChain((await context.params).id), 201),
  );
}
