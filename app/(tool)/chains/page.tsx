import { ChainList } from "@/components/chain-list";
import { listChains } from "@/lib/chains";
import { requirePageAdmin } from "@/lib/page-auth";
import { db } from "@/lib/db";
import { databaseError } from "@/lib/http";
export default async function ChainsPage() {
  await requirePageAdmin();
  const [chains, runs] = await Promise.all([
    listChains(),
    db()
      .from("prompt_chain_runs")
      .select("prompt_chain_id,status,created_at")
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);
  databaseError(runs.error);
  return <ChainList chains={chains} latestRuns={runs.data ?? []} />;
}
