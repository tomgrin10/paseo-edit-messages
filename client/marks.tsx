import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Icon, Markdown } from "@getpaseo/plugin/client/ui";
import { useState, useSyncExternalStore } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { z } from "zod";
import { shownTime } from "../shared/words.ts";
import { binIcon, clipIcon, pencilIcon } from "./icons.ts";
import { picture } from "./picture.ts";
import type { Actions } from "./actions.ts";
import type { Message, Store } from "./store.ts";

export const oldSchema = z.object({ ids: z.array(z.string()), text: z.string(), images: z.array(z.object({ name: z.string(), path: z.string() })) });

export const lineSchema = z.object({ id: z.string() });

/** Hebrew and Arabic go their own way, line by line, also inside an English sentence. Phones do this by themselves. */
export const ownDirection = (Platform.OS === "web" ? { unicodeBidi: "plaintext", textAlign: "start" } : {}) as object;
const apart = (Platform.OS === "web" ? { unicodeBidi: "plaintext" } : {}) as object;

export function marks(store: Store, actions: Actions) {
  const takeBack = (m: Message) => actions.takeBack(m).catch((error) => store.set({ problem: { agentId: m.agentId, text: String((error as Error)?.message ?? error) } }));

  /** The old message: still there and readable, dimmed, with what happened to it. */
  function OldMessage({ item, theme, agentId, layout, timestamp }: PluginTimelineItemProps<z.output<typeof oldSchema>>) {
    const c = theme.colors, d = item.data, size = theme.fontSize?.content ?? 15;
    const correction = useSyncExternalStore(store.subscribe, () => store.of(...d.ids));
    const [hover, setHover] = useState(false);
    const pictures = d.images.flatMap((i) => { const markdown = picture(i); return markdown ? [{ name: i.name, markdown }] : []; });
    const files = correction?.files ?? d.images.map((i) => i.name), named = files.filter((f) => !pictures.some((p) => p.name === f)), edited = correction?.kind === "edit", shown = hover || layout.compact;
    const message = () => ({ agentId, ids: d.ids, text: d.text, sentAt: correction?.sentAt ?? timestamp.getTime(), files });
    const icon = (glyph: { svg: string }, label: string, onPress: () => void) => <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={{ padding: 4, opacity: shown ? 1 : 0 }}><Icon icon={glyph} size={16} color={c.foregroundMuted} /></Pressable>;
    return <View testID="edit-messages-old" style={{ alignItems: "flex-end", marginTop: 16 }}>
      <View onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)} style={{ alignItems: "flex-end", maxWidth: "100%" }}>
        <View style={{ maxWidth: "100%", backgroundColor: c.surface2, borderRadius: 16, borderTopRightRadius: 4, padding: 16 }}>
          {pictures.map((p, i) => <View key={`${i}${p.name}`} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8, opacity: 0.7 }}>
            <View style={{ width: 18, height: 18, borderRadius: 3, overflow: "hidden", justifyContent: "center" }}><Markdown>{p.markdown}</Markdown></View>
            <Text style={{ color: c.foregroundMuted, fontSize: 13 }}>{p.name}</Text>
          </View>)}
          {named.map((f, i) => <View key={`${i}${f}`} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 }}><Icon icon={clipIcon} size={14} color={c.foregroundMuted} /><Text style={{ color: c.foregroundMuted, fontSize: 13 }}>{f}</Text></View>)}
          <Text selectable style={{ color: c.foregroundMuted, fontSize: size, lineHeight: Math.round(size * 1.4), ...ownDirection }}>{d.text}</Text>
        </View>
        <View style={{ height: 24, marginTop: 8, flexDirection: "row", alignItems: "center", gap: 8 }}>
          {edited ? <>{icon(pencilIcon, "Edit message", () => store.set({ editing: message() }))}{icon(binIcon, "Take back message", () => void takeBack(message()))}</> : null}
          <Text style={{ color: c.foregroundMuted, fontSize: 13 }}>{edited ? "Edited" : "Taken back"}</Text>
          {correction?.state === "pending" ? <Pressable accessibilityRole="button" hitSlop={10} onPress={() => void actions.undo(correction.id)}><Text style={{ color: c.foreground, fontSize: 13, fontWeight: "600" }}>Undo</Text></Pressable> : null}
        </View>
      </View>
    </View>;
  }

  /** The correction the agent got: one small line where it was sent, not a second bubble. */
  function CorrectionLine({ item, theme }: PluginTimelineItemProps<z.output<typeof lineSchema>>) {
    const d = useSyncExternalStore(store.subscribe, () => store.byId(item.data.id));
    if (!d) return null;
    const c = theme.colors, when = shownTime(new Date(d.sentAt), new Date()), strong = { color: c.foreground, ...apart };
    return <View testID="edit-messages-line" style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginVertical: 16 }}>
      <View style={{ height: 19, justifyContent: "center" }}><Icon icon={d.kind === "edit" ? pencilIcon : binIcon} size={14} color={c.foregroundMuted} /></View>
      <Text selectable style={{ color: c.foregroundMuted, fontSize: 13, lineHeight: 19, flexShrink: 1 }}>
        {d.kind === "take-back" ? `You took back your message from ${when}`
          : d.from !== undefined ? <>{`You edited your message from ${when}: `}<Text style={{ textDecorationLine: "line-through", ...apart }}>{d.from}</Text>{" → "}<Text style={strong}>{d.to}</Text></>
          : <>{`You edited your message from ${when}: `}<Text style={strong}>{d.text}</Text></>}
      </Text>
    </View>;
  }
  return { OldMessage, CorrectionLine };
}
