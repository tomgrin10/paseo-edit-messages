import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import { z } from "zod";
import { shownTime } from "../shared/words";
import { undoTakeBack } from "./actions";

export const markSchema = z.object({ kind: z.enum(["edited", "taking-back", "taken-back"]), key: z.string(), text: z.string(), sentAt: z.number(), files: z.array(z.string()) });
export const correctionSchema = z.object({ kind: z.enum(["edit", "take-back"]), sentAt: z.number(), from: z.string().optional(), to: z.string().optional(), text: z.string().optional() });

/** The old message: still there and readable, dimmed, with what happened to it. */
export function OldMessage({ item, theme }: PluginTimelineItemProps<z.output<typeof markSchema>>) {
  const c = theme.colors, d = item.data, size = theme.fontSize?.content ?? 15;
  const label = d.kind === "edited" ? "Edited" : "Taken back";
  return <View testID="edit-messages-old" style={{ alignItems: "flex-end", marginTop: 16 }}>
    <View style={{ maxWidth: "100%", backgroundColor: c.surface2, borderRadius: 16, borderTopRightRadius: 4, padding: 16 }}>
      {d.files.map((f) => <View key={f} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 }}><Icon name="Paperclip" size={14} color={c.foregroundMuted} /><Text style={{ color: c.foregroundMuted, fontSize: 13 }}>{f}</Text></View>)}
      <Text selectable style={{ color: c.foregroundMuted, fontSize: size, lineHeight: Math.round(size * 1.4) }}>{d.text}</Text>
    </View>
    <View style={{ height: 24, marginTop: 8, flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Text style={{ color: c.foregroundMuted, fontSize: 13 }}>{label}</Text>
      {d.kind === "taking-back" ? <Pressable accessibilityRole="button" hitSlop={10} onPress={() => undoTakeBack(d.key)}><Text style={{ color: c.foreground, fontSize: 13, fontWeight: "600" }}>Undo</Text></Pressable> : null}
    </View>
  </View>;
}

/** The correction the agent got: one small line where it was sent, not a second bubble. */
export function CorrectionLine({ item, theme }: PluginTimelineItemProps<z.output<typeof correctionSchema>>) {
  const c = theme.colors, d = item.data, when = shownTime(new Date(d.sentAt), new Date());
  const muted = { color: c.foregroundMuted, fontSize: 13, lineHeight: 19 }, strong = { color: c.foreground };
  return <View testID="edit-messages-line" style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginVertical: 16 }}>
    <View style={{ height: 19, justifyContent: "center" }}><Icon name={d.kind === "edit" ? "Pencil" : "Trash2"} size={14} color={c.foregroundMuted} /></View>
    <Text selectable style={{ ...muted, flexShrink: 1 }}>
      {d.kind === "take-back" ? `You took back your message from ${when}`
        : d.from !== undefined ? <>{`You edited your message from ${when}: `}<Text style={{ textDecorationLine: "line-through" }}>{d.from}</Text>{" → "}<Text style={strong}>{d.to}</Text></>
        : <>{`You edited your message from ${when}: `}<Text style={strong}>{d.text}</Text></>}
    </Text>
  </View>;
}
