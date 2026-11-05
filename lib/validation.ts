import { z } from "zod";
import type { ChainDocument, Model } from "./types";

export const uuid = z.uuid();
export const stepSchema = z
  .object({
    id: uuid,
    name: z.string().trim().min(1).max(200),
    llm_model_id: uuid.nullable(),
    system_prompt: z.string().max(10_000),
    user_prompt: z.string().max(10_000),
    include_image: z.boolean(),
    output_format: z.enum(["text", "captions"]),
  })
  .strict();
export const documentSchema = z
  .object({
    name: z.string().trim().min(1, "Give your chain a name.").max(200),
    description: z.string().trim().max(2000),
    steps: z.array(stepSchema).max(30),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      new Set(value.steps.map((step) => step.id)).size !== value.steps.length
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Step IDs must be unique.",
        path: ["steps"],
      });
    }
  });
export const saveSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    document: documentSchema,
  })
  .strict();
export function chainIssues(
  chain: ChainDocument,
  models: Model[],
): { index: number; message: string }[] {
  const issues: { index: number; message: string }[] = [];
  if (!chain.steps.length)
    issues.push({ index: -1, message: "Add at least one step." });
  chain.steps.forEach((step, index) => {
    const model = models.find((model) => model.id === step.llm_model_id);
    if (!model || !model.enabled || !model.supported)
      issues.push({ index, message: "Choose an enabled Gemini model." });
    if (!step.user_prompt.trim() && !step.system_prompt.trim())
      issues.push({ index, message: "Add a prompt." });
    if (step.output_format === "captions" && index !== chain.steps.length - 1)
      issues.push({ index, message: "Five captions must be the final step." });
    if (index === chain.steps.length - 1 && step.output_format !== "captions")
      issues.push({
        index,
        message: "The final step must output five captions.",
      });
  });
  return issues;
}
export function parseCaptions(value: unknown): string[] {
  const captions = z
    .object({ captions: z.array(z.string().trim().min(1).max(100)).length(5) })
    .strict()
    .parse(value).captions;
  if (
    new Set(captions.map((caption) => caption.toLocaleLowerCase())).size !== 5
  )
    throw new Error("The model repeated a caption.");
  if (captions.some((caption) => caption.split(/\s+/).length > 14))
    throw new Error("A caption exceeds 14 words.");
  return captions;
}
export function moveStep<T>(steps: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= steps.length || to >= steps.length)
    return steps;
  const next = [...steps];
  const [step] = next.splice(from, 1);
  next.splice(to, 0, step);
  return next;
}
export function safeReturnPath(value: string | null) {
  return value &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !/[\\\r\n]/.test(value)
    ? value
    : "/chains";
}
export function googleSuperadmin(
  user: {
    email_confirmed_at?: string | null;
    identities?: { provider: string }[];
  },
  permission: unknown,
) {
  return Boolean(
    user.email_confirmed_at &&
    user.identities?.some((identity) => identity.provider === "google") &&
    permission === true,
  );
}
