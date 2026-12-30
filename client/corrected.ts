import type { PluginTimelineTransformerContribution } from "@getpaseo/plugin/client";
import type { Host } from "./actions.ts";
import type { Store } from "./store.ts";

type Transformer = PluginTimelineTransformerContribution<"user_message">;

/**
 * Draws a corrected message as ours, and the correction as one line. Only there while there are corrections: with none,
 * Paseo has nothing to ask us about any message. `again` puts a new one in place, because Paseo asks only a new one about
 * the messages it already shows.
 */
export function corrected(store: Store, cardWords: Host["cardWords"], add: (transformer: Transformer) => () => void): { again(): void; stop(): void } {
  let remove: (() => void) | null = null;
  const stop = () => { remove?.(); remove = null; };
  const again = () => {
    stop();
    if (!store.size) return;
    remove = add({
      id: "corrected", query: { itemType: "user_message" },
      transform({ item }) {
        const line = store.byId(item.messageId) ?? store.byId(item.clientMessageId);
        if (line) return { items: [{ type: "plugin", kind: "correction", version: 1, data: { id: line.id } }] };
        const mark = store.of(item.messageId, item.clientMessageId);
        // Another plugin's card shows by itself what happened to its message.
        if (!mark || cardWords(item) !== null) return undefined;
        return { items: [{ type: "plugin", kind: "old-message", version: 1, data: { ids: mark.of, text: item.text, images: (item.images ?? []).map((i) => ({ name: i.fileName || "image", path: i.path })) } }] };
      },
    });
  };
  store.onRows(again);
  return { again, stop };
}
