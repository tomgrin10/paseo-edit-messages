/**
 * Whose words a message holds. Only the message's own id says it:
 * - `msg_<time>_…`: typed in Paseo, on any device. The app makes these ids itself.
 * - `by-person:…`: a plugin only passed on what a person wrote here (Defer, for a message sent later).
 *
 * Paseo's name on a message (`author`) is needed too, but says little: plugins send in the person's name as well, like
 * "/compact …" or a batch of tasks. Their ids are a plain UUID, which Paseo gives to every message sent without one.
 */
export const BY_PERSON = "by-person:";
const TYPED_IN_PASEO = /^msg_\d+_/;

export function isYours(message: { author?: unknown; clientMessageId?: unknown }): boolean {
  const id = message.clientMessageId;
  return typeof id === "string" && (id.startsWith(BY_PERSON) || (!!message.author && TYPED_IN_PASEO.test(id)));
}

/** A waiting message has no name on it at all, so only an id that says it counts. */
export const isYoursWaiting = (id: string): boolean => id.startsWith(BY_PERSON) || TYPED_IN_PASEO.test(id);

/** A chat keeps what others asked the agent as a line of its own. Reports ("agent finished", a pull request) are not messages. */
export function askedBy(item: { type: string; callId?: string; name?: string }): "agent" | "schedule" | null {
  if (item.type !== "tool_call") return null;
  if (item.callId?.startsWith("paseo-system:")) return "schedule";
  return item.name === "agent_message" && item.callId?.startsWith("paseo-agent-message:") ? "agent" : null;
}
