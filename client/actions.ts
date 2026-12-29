import type { PluginClientContext } from "@getpaseo/plugin/client";
import { editWords, smallChange, takeBackWords } from "../shared/words";
import { store, type Message } from "./store";

export const UNDO_MS = 6000;
const waiting = new Map<string, ReturnType<typeof setTimeout>>();
let paseo: PluginClientContext["paseo"];
export const connect = (client: PluginClientContext) => { paseo = client.paseo; };

const original = (m: Message) => ({ text: m.text, sentAt: new Date(m.sentAt), files: m.files });

export async function sendEdit(m: Message, next: string) {
  const words = editWords(original(m), next, new Date());
  const small = smallChange(m.text, next);
  store.addCorrection(words, { kind: "edit", sentAt: m.sentAt, ...(small ?? { text: next.trim() }) });
  await paseo.agents.ref(m.agentId).send(words);
  store.setMark(m.key, { kind: "edited", at: Date.now(), original: m });
}

export function takeBack(m: Message, fromCommand = false) {
  if (store.mark(m.key)?.kind.startsWith("tak")) return;
  if (fromCommand) store.setPending(m);
  store.setMark(m.key, { kind: fromCommand ? "taken-back" : "taking-back", at: Date.now(), original: m });
  waiting.set(m.key, setTimeout(() => {
    waiting.delete(m.key); store.setPending(null);
    const words = takeBackWords(original(m), new Date());
    store.addCorrection(words, { kind: "take-back", sentAt: m.sentAt });
    void paseo.agents.ref(m.agentId).send(words).then(() => store.setMark(m.key, { kind: "taken-back", at: Date.now(), original: m }), () => store.setMark(m.key, null));
  }, UNDO_MS));
}

export function undoTakeBack(key: string) {
  const timer = waiting.get(key);
  if (!timer) return;
  clearTimeout(timer); waiting.delete(key); store.setPending(null); store.setMark(key, null);
}

/** The newest message a person sent this agent. Our own corrections don't count; an older message is never taken instead. */
export async function lastMessage(agentId: string): Promise<Message | null> {
  const page = await paseo.agents.ref(agentId).timeline.refetch({ direction: "tail", limit: 200 });
  for (const entry of [...page.entries].reverse()) {
    const item = entry.item;
    if (item.type !== "user_message" || !item.messageId || store.correction(item.text)) continue;
    return { agentId, key: item.messageId, text: item.text, sentAt: new Date(entry.timestamp).getTime(), files: (item.images ?? []).map((i) => i.fileName) };
  }
  return null;
}
