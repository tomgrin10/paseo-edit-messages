/** The little of Paseo's client this needs. The rights are those of whoever's client it is. */
export interface Chats { agents: { ref(id: string): { refresh(): Promise<unknown>; timeline: { refetch(options: { direction: "tail"; limit: number }): Promise<unknown> } } } }

/** Paseo's own words for a chat that doesn't exist, and for one outside a caller's rights. Any other error means we couldn't ask. */
const NOT_THERE = /\bagent not found\b|\bunknown agent\b/i, NOT_YOURS = /\boutside session scope\b/i;

/**
 * Whether a chat is there for this client. Throws when nobody could tell.
 * `refresh()` also answers null for a living chat in a workspace without a project (Paseo 0.22 and newer hide those from a
 * plugin's client), so null alone means nothing. Reading its history isn't hidden, keeps the client's rights and wakes nobody.
 */
export async function there(paseo: Chats, agentId: string): Promise<boolean> {
  const chat = paseo.agents.ref(agentId);
  if ((await chat.refresh()) !== null) return true;
  try { await chat.timeline.refetch({ direction: "tail", limit: 1 }); return true; }
  catch (error) { const why = String((error as Error)?.message ?? error); if (NOT_THERE.test(why) || NOT_YOURS.test(why)) return false; throw error; }
}
