/**
 * Whose words a message holds. Only the message's own id says it:
 * - `msg_<time>_…`: typed in Paseo, on any device. The app makes these ids itself.
 * - `by-person:…`: a plugin only passed on what a person wrote here (Defer, for a message sent later).
 *
 * Paseo's name on a message (`author`) is needed too, but says little: plugins send in the person's name as well, like
 * "/compact …" or a batch of tasks. Their ids are a plain UUID, which Paseo gives to every message sent without one.
 *
 * With several people on one Paseo, the name has to be the account this app is signed in with. A message without a name
 * could then be anyone's, so it counts for nobody.
 */
export const BY_PERSON = "by-person:";
const TYPED_IN_PASEO = /^msg_\d+_/;

/** The account this app is signed in with, and whether it is the only person's on this Paseo. */
export interface Me { accountId: string; alone: boolean }

/** `me` is null until Paseo has said who that is: nothing is yours until then. */
export function isYours(message: { author?: unknown; clientMessageId?: unknown }, me: Me | null): boolean {
  const id = message.clientMessageId;
  if (!me || typeof id !== "string") return false;
  if (message.author) return (message.author as { accountId?: unknown }).accountId === me.accountId && (id.startsWith(BY_PERSON) || TYPED_IN_PASEO.test(id));
  return id.startsWith(BY_PERSON) && me.alone;
}

/** A waiting message has no name on it at all, so only an id that says it counts, and only for someone who is alone here. */
export const isYoursWaiting = (id: string, me: Me): boolean => me.alone && (id.startsWith(BY_PERSON) || TYPED_IN_PASEO.test(id));

/** A chat keeps what others asked the agent as a line of its own. Reports ("agent finished", a pull request) are not messages. */
export function askedBy(item: { type: string; callId?: string; name?: string }): "agent" | "schedule" | null {
  if (item.type !== "tool_call") return null;
  if (item.callId?.startsWith("paseo-system:")) return "schedule";
  return item.name === "agent_message" && item.callId?.startsWith("paseo-agent-message:") ? "agent" : null;
}
