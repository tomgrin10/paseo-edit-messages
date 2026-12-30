import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

/** How long a take-back can be undone before the agent hears of it. */
export const UNDO_MS = 6000;
const behaviorSchema = z.enum(["steer", "interrupt", "queue"]);
export type Behavior = z.output<typeof behaviorSchema>;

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
  /** An edit of only the person's own words; the rest of the message, around them, still counts. */
  part: z.boolean().optional(),
  /** What a pending take-back will say, and how it goes to an agent that is working. */
  words: z.string().optional(),
  behavior: behaviorSchema.optional(),
});
export type Correction = z.output<typeof correctionSchema>;
const list = z.object({ corrections: z.array(correctionSchema) });

/** Whose app is listening, and whether that is the only person on this Paseo. The host says it: an app older than Paseo 0.23 knows no accounts. */
const meSchema = z.object({ accountId: z.string(), alone: z.boolean() });
export const watchCorrections = defineSubscription({ name: "corrections.watch", permissions: ["workspace.read"], input: z.object({}), event: list.extend({ me: meSchema, failed: z.object({ agentId: z.string(), text: z.string() }).optional() }) });
export const saveCorrection = defineRpc({ name: "corrections.save", permissions: ["workspace.write"], input: correctionSchema, output: list });
/** Holds a take-back for the Undo time, then tells the agent. */
export const holdTakeBack = defineRpc({ name: "take-back.hold", permissions: ["workspace.write"], input: correctionSchema, output: list });
export const undoTakeBack = defineRpc({ name: "take-back.undo", permissions: ["workspace.write"], input: z.object({ id: z.string() }), output: list.extend({ undone: z.boolean() }) });
