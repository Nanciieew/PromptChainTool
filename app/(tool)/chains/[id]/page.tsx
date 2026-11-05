import { notFound } from "next/navigation";
import { ChainEditor } from "@/components/chain-editor";
import { readChain, listModels } from "@/lib/chains";
import { AppError } from "@/lib/auth";
import { requirePageAdmin } from "@/lib/page-auth";
export default async function ChainPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePageAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [chain, models] = await Promise.all([
    readChain(id),
    listModels(),
  ]).catch((error) => {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  });
  return <ChainEditor key={chain.id} initial={chain} models={models} />;
}
