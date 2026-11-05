import { notFound } from "next/navigation";
import { RunDetail } from "@/components/run-panels";
import { runDetails } from "@/lib/runs";
import { AppError } from "@/lib/auth";
import { requirePageAdmin } from "@/lib/page-auth";
export default async function RunPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePageAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const detail = await runDetails(id).catch((e) => {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  });
  return <RunDetail initial={detail} />;
}
