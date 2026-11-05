import { serve } from "inngest/next";
import { inngest } from "@/lib/inngest/client";
import { executeChain, recoverDispatch } from "@/lib/inngest/functions";
export const runtime = "nodejs";
export const maxDuration = 180;
export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [executeChain, recoverDispatch],
});
