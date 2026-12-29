import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

/** One correction the agent got (or gets when the Undo time is over). Only corrected messages are ever stored. */
export const correctionSchema = z.object({
  /** The id our correction was sent under, so its own row is known without comparing text. */
  id: z.string().min(1),
  agentId: z.string().min(1),
  /** Every id Paseo knows the corrected message by. */
  of: z.array(z.string().min(1)).min(1),
  kind: z.enum(["edit", "take-back"]),
  state: z.enum(["pending", "sent"]),
  at: z.number(),
  sentAt: z.number(),
  /** The new text of an edit, and the changed words when that said it all. */
  text: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  files: z.array(z.string()),
  /** What a pending take-back will say. */
  words: z.string().optional(),
});
export type Correction = z.output<typeof correctionSchema>;
const list = z.object({ corrections: z.array(correctionSchema) });

export const watchCorrections = defineSubscription({ name: "corrections.watch", permissions: ["workspace.read"], input: z.object({}), event: list });
export const saveCorrection = defineRpc({ name: "corrections.save", permissions: ["workspace.write"], input: correctionSchema, output: list });
export const removeCorrection = defineRpc({ name: "corrections.remove", permissions: ["workspace.write"], input: z.object({ id: z.string() }), output: list });
