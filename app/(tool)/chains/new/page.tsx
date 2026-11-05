import { ChainEditor } from "@/components/chain-editor";
import { listModels } from "@/lib/chains";
import { requirePageAdmin } from "@/lib/page-auth";
export default async function NewChainPage() {
  await requirePageAdmin();
  return <ChainEditor initial={null} models={await listModels()} />;
}
