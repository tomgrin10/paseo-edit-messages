import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Actions, type Host, type QueueItem } from "./client/actions.ts";
import { addEditor, cardWords, onMeeting } from "./client/cards.ts";
import { corrected } from "./client/corrected.ts";
import { editor } from "./client/editor.ts";
import { editBox } from "./client/edit-box.tsx";
import { binIcon, pencilIcon } from "./client/icons.ts";
import { lineSchema, marks, oldSchema } from "./client/marks.tsx";
import { startRowButtons } from "./client/row-buttons.ts";
import { Store } from "./client/store.ts";
import type { Me } from "./shared/whose.ts";
import { holdTakeBack, saveCorrection, undoTakeBack, watchCorrections } from "./shared/contract.ts";

/** The person's own choice for a message to a working agent, which the web and desktop app keep here. Steer is Paseo's default. */
function sendBehavior(): "steer" | "interrupt" | "queue" {
  try {
    const chosen = (JSON.parse(globalThis.localStorage?.getItem("@paseo:app-settings") ?? "{}") as { sendBehavior?: string }).sendBehavior;
    if (chosen === "interrupt" || chosen === "queue") return chosen;
  } catch { /* the default */ }
  return "steer";
}

export default function contribute(client: PluginClientContext) {
  const agent = (id: string) => client.paseo.agents.ref(id);
  /** Known once there is a connection, without asking anyone. */
  const hostId = () => { try { return agent("this-host").address.serverId; } catch { return null; } };
  let known: Me | null = null;
  const me = async (): Promise<Me> => {
    const [{ currentAccount }, { accounts }] = await Promise.all([client.paseo.access.status(), client.paseo.access.accounts.list()]);
    return (known = { accountId: currentAccount.id, alone: accounts.every((a) => a.service || a.id === currentAccount.id) });
  };
  const learn = () => void me().catch(() => undefined);
  const host: Host = {
    send: (id, text, options) => agent(id).send(text, options as Parameters<ReturnType<typeof agent>["send"]>[1]),
    tail: async (id) => (await agent(id).timeline.refetch({ direction: "tail", limit: 200 })).entries as Awaited<ReturnType<Host["tail"]>>,
    queue: async (id) => (await agent(id).queue.list()).items as QueueItem[],
    withdraw: async (id, messageId) => { const r = await agent(id).queue.withdraw(messageId); return r.withdrawn ? (r.item as QueueItem) : null; },
    save: async (correction) => (await client.rpc(saveCorrection, correction)).corrections,
    hold: async (correction) => (await client.rpc(holdTakeBack, correction)).corrections,
    undo: (id) => client.rpc(undoTakeBack, { id }),
    behavior: sendBehavior, me,
    cardWords: (message) => cardWords(hostId(), message),
  };
  const store = new Store(), actions = new Actions(store, host), { OldMessage, CorrectionLine } = marks(store, actions);

  client.addTimelineRenderer({ kind: "old-message", version: 1, schema: oldSchema, Component: OldMessage });
  client.addTimelineRenderer({ kind: "correction", version: 1, schema: lineSchema, Component: CorrectionLine });
  client.addChatFooterItem({ id: "edit-box", Component: editBox(store, actions) });

  const rows = corrected(store, host.cardWords, (transformer) => client.addTimelineTransformer(transformer) as () => void);
  // A card that comes or goes: only a transformer that is new is asked again about the messages on screen.
  const meeting = onMeeting(rows.again), leave = addEditor(editor(store, actions, hostId, () => known));
  const watching = client.subscribe(watchCorrections, {}, ({ corrections, failed }) => { if (!failed) learn(); actions.received(corrections, failed); });
  const joined = client.paseo.access.accounts.observe(learn);

  for (const [id, title, icon, kind] of [["edit-last", "Edit my last message", pencilIcon, "edit"], ["take-back-last", "Take back my last message", binIcon, "take-back"]] as const) {
    client.addAction({ id, title, icon, context: "agent", run: ({ agent }) => actions.runOnLast(agent.id, kind) });
    client.addCommandCenterItem({ id, action: id });
    client.addSlashCommand({ name: id, description: title, argumentHint: "", context: "agent", onSubmit: ({ agent }) => actions.runOnLast(agent.id, kind) });
  }
  // Up to my last message. Types no letter on any keyboard, and Settings, Shortcuts can change it. Taking back has no keys of its own: too easy to hit by mistake.
  client.addKeybinding({ action: "edit-last", combo: "Mod+Alt+ArrowUp" });
  const stopButtons = startRowButtons({
    me: () => known,
    ours: (agentId, hostId) => store.ours(agentId, hostId),
    edit: (m) => store.set({ editing: m }),
    takeBack: (m) => void actions.takeBack(m).catch((error) => store.set({ problem: { agentId: m.agentId, text: String((error as Error)?.message ?? error) } })),
  });
  return () => { leave(); meeting(); stopButtons(); watching(); joined(); rows.stop(); };
}
