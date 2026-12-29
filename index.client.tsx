import type { PluginClientContext } from "@getpaseo/plugin/client";
import { connect, lastMessage, takeBack } from "./client/actions";
import { EditBox } from "./client/edit-box";
import { CorrectionLine, correctionSchema, markSchema, OldMessage } from "./client/marks";
import { startRowButtons } from "./client/row-buttons";
import { store, type Message } from "./client/store";

export default function contribute(client: PluginClientContext) {
  connect(client);
  client.addTimelineRenderer({ kind: "old-message", version: 1, schema: markSchema, Component: OldMessage });
  client.addTimelineRenderer({ kind: "correction", version: 1, schema: correctionSchema, Component: CorrectionLine });
  client.addChatFooterItem({ id: "edit-box", Component: EditBox });
  // One lookup per message; only corrected ones come back as our rows.
  const register = () => client.addTimelineTransformer({
    id: "corrected", query: { itemType: "user_message" },
    transform({ item }) {
      const mark = store.mark(item.messageId);
      if (mark) return { items: [{ type: "plugin", kind: "old-message", version: 1, data: { kind: mark.kind, key: mark.original.key, text: item.text, sentAt: mark.original.sentAt, files: mark.original.files } }] };
      const correction = store.correction(item.text);
      if (correction) return { items: [{ type: "plugin", kind: "correction", version: 1, data: { ...correction } }] };
      return undefined;
    },
  });
  let remove = register();
  store.onMarks(() => { remove(); remove = register(); });
  for (const [id, title, icon, name, run] of [
    ["edit-last", "Edit my last message", "Pencil", "edit-last", (m: Message) => store.edit(m)],
    ["take-back-last", "Take back my last message", "Trash2", "take-back-last", (m: Message) => takeBack(m, true)],
  ] as const) {
    client.addCommandCenterItem({ id, title, icon, context: "agent", onSelect: async ({ agent }) => { const m = await lastMessage(agent.id); if (m) run(m); } });
    client.addSlashCommand({ name, description: title, argumentHint: "", context: "agent", onSubmit: async ({ agent }) => { const m = await lastMessage(agent.id); if (m) run(m); } });
  }
  const stop = startRowButtons({ edit: (m) => store.edit(m), takeBack: (m) => takeBack(m) });
  return () => { stop(); remove(); };
}
