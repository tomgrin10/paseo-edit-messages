/**
 * Whose words a message holds.
 *
 * Paseo names the person behind everything an app, a phone or their own connection sends (`author`), and nobody behind what
 * a plugin sends from the host. Two things it can't say, the message's own id does:
 * - `by-person:…`: a plugin only passed on what a person wrote here (Defer, for a message sent later).
 * - any other word in front (`slack-…`): a plugin brought it in over the person's own connection, so the name says nothing.
 */
export const BY_PERSON = "by-person:";
const TYPED_IN_PASEO = /^msg_\d+_/;
const PLAIN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function isYours(message: { author?: unknown; clientMessageId?: unknown }): boolean {
  const id = message.clientMessageId;
  if (typeof id !== "string") return !!message.author;
  return id.startsWith(BY_PERSON) || (!!message.author && (TYPED_IN_PASEO.test(id) || PLAIN.test(id)));
}

/** A waiting message has no name on it at all, so only an id that says it counts. */
export const isYoursWaiting = (id: string): boolean => id.startsWith(BY_PERSON) || TYPED_IN_PASEO.test(id);

/** A chat keeps what others asked the agent as a line of its own. Reports ("agent finished", a pull request) are not messages. */
export function askedBy(item: { type: string; callId?: string; name?: string }): "agent" | "schedule" | null {
  if (item.type !== "tool_call") return null;
  if (item.callId?.startsWith("paseo-system:")) return "schedule";
  return item.name === "agent_message" && item.callId?.startsWith("paseo-agent-message:") ? "agent" : null;
}
