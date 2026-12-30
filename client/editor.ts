import { isYours, type Me } from "../shared/whose.ts";
import type { Actions } from "./actions.ts";
import type { CardMessage, CardState, Editor } from "./cards.ts";
import type { Message, Store } from "./store.ts";

const EDITED: CardState = Object.freeze({ kind: "edited" }), TOLD: CardState = Object.freeze({ kind: "taken-back", undo: false }), HELD: CardState = Object.freeze({ kind: "taken-back", undo: true });

/** What another plugin's card can ask of this one. The card says which message it is; that it is the person's own, only its id says: a card knows no name. */
export function editor(store: Store, actions: Actions, hostId: () => string | null, me: () => Me | null): Omit<Editor, "version"> {
  const state = (ids: readonly string[]): CardState => { const c = store.of(...ids); return !c ? null : c.kind === "edit" ? EDITED : c.state === "pending" ? HELD : TOLD; };
  const problem = (agentId: string, error: unknown) => store.set({ problem: { agentId, text: error instanceof Error ? error.message : String(error) } });
  const mine = (m: CardMessage): Message | null => {
    if (!m.ids.some((id) => isYours({ clientMessageId: id }, me()))) { problem(m.agentId, "I can't tell whether you wrote this message, so it stays as it is."); return null; }
    if (state(m.ids)?.kind === "taken-back") { problem(m.agentId, "This message is already taken back."); return null; }
    return { agentId: m.agentId, ids: [...m.ids], text: m.words, sentAt: m.sentAt, files: [...(m.files ?? [])], part: true };
  };
  return {
    hostId, state, subscribe: store.subscribe,
    edit(card) { const m = mine(card); if (m) store.set({ editing: m }); },
    takeBack(card) { const m = mine(card); if (m) actions.takeBack(m).catch((error) => problem(m.agentId, error)); },
    undo(ids) { const c = store.of(...ids); if (c?.state === "pending") void actions.undo(c.id); },
  };
}
