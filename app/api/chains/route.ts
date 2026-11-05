import { body, endpoint, json } from "@/lib/http";
import { listChains, saveChain } from "@/lib/chains";
import { documentSchema } from "@/lib/validation";
export function GET(request: Request) {
  return endpoint(request, async () => json(await listChains()));
}
export function POST(request: Request) {
  return endpoint(request, async () =>
    json(
      await saveChain(null, 0, documentSchema.parse(await body(request))),
      201,
    ),
  );
}
