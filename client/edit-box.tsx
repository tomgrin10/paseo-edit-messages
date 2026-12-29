import type { PluginChatFooterItemProps } from "@getpaseo/plugin/client";
import { Icon, Modal, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Platform, Pressable, Text, TextInput, View } from "react-native";
import { shownTime } from "../shared/words";
import { sendEdit, undoTakeBack } from "./actions";
import { store, type Message } from "./store";

type Theme = PluginChatFooterItemProps["theme"];
const drafts = new Map<string, string>();
const mac = typeof navigator !== "undefined" && /Mac/.test(navigator.platform ?? "");

function Body({ message, theme, compact, close }: { message: Message; theme: Theme; compact: boolean; close(): void }) {
  const c = theme.colors, toast = useToast(), size = theme.fontSize?.content ?? 15;
  const [text, setText] = useState(() => drafts.get(message.key) ?? message.text);
  const [busy, setBusy] = useState(false);
  const input = useRef<TextInput>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const ready = !busy && text.trim().length > 0 && text.trim() !== message.text.trim();
  const change = (next: string) => { setText(next); drafts.set(message.key, next); };
  const send = async () => {
    if (!ready) return;
    setBusy(true);
    try { await sendEdit(message, text); drafts.delete(message.key); close(); }
    catch (error) { setBusy(false); toast.error(error instanceof Error ? error.message : String(error)); }
  };
  const lines = Math.min(12, Math.max(4, text.split("\n").reduce((n, l) => n + Math.ceil((l.length + 1) / (compact ? 38 : 62)), 0)));
  const height = compact ? 44 : 32;
  return <>
    <TextInput ref={input} testID="edit-messages-input" accessibilityLabel="New text" multiline value={text} onChangeText={change}
      onKeyPress={(e) => { const k = e.nativeEvent as { key: string; metaKey?: boolean; ctrlKey?: boolean }; if (k.key === "Enter" && (k.metaKey || k.ctrlKey)) { e.preventDefault(); void send(); } }}
      style={{ color: c.foreground, backgroundColor: c.surface2, borderColor: c.border, borderWidth: 1, borderRadius: 8, padding: 12, fontSize: compact ? 16 : size, lineHeight: Math.round((compact ? 16 : size) * 1.4), height: lines * Math.round((compact ? 16 : size) * 1.4) + 26, textAlignVertical: "top", ...(Platform.OS === "web" ? { outlineStyle: "none", resize: "none" } as object : null) }} />
    {message.files.length ? <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><Icon name="Paperclip" size={14} color={c.foregroundMuted} /><Text style={{ color: c.foregroundMuted, fontSize: 13 }}>{`${message.files.join(", ")} stays on the message`}</Text></View> : null}
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <Text style={{ color: c.foregroundMuted, fontSize: 13, lineHeight: 18, flex: 1 }}>The agent gets a short correction.</Text>
      <Pressable testID="edit-messages-send" accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready} onPress={() => void send()}
        style={{ minHeight: height, paddingHorizontal: 14, borderRadius: 8, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.accent, opacity: ready ? 1 : 0.45 }}>
        <Text style={{ color: c.accentForeground, fontSize: 14, fontWeight: "600" }}>Send correction</Text>
        {compact ? null : <Text style={{ color: c.accentForeground, opacity: 0.7, fontSize: 12 }}>{mac ? "⌘↵" : "Ctrl ↵"}</Text>}
      </Pressable>
    </View>
  </>;
}

/** Sits in the chat and draws nothing until a message of this agent is being edited. */
export function EditBox({ agentId, theme, layout }: PluginChatFooterItemProps) {
  const message = useSyncExternalStore(store.subscribe, () => { const m = store.editing(); return m?.agentId === agentId ? m : null; });
  const pending = useSyncExternalStore(store.subscribe, () => { const m = store.pending(); return m?.agentId === agentId ? m : null; });
  if (pending) return <View testID="edit-messages-pending" style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, paddingTop: 24, paddingBottom: 8 }}>
    <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>{`Message from ${shownTime(new Date(pending.sentAt), new Date())} taken back`}</Text>
    <Pressable accessibilityRole="button" hitSlop={12} onPress={() => undoTakeBack(pending.key)}><Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>Undo</Text></Pressable>
  </View>;
  if (!message) return null;
  const close = () => store.edit(null);
  return <Modal open title={`Edit your message from ${shownTime(new Date(message.sentAt), new Date())}`} icon={<Icon name="Pencil" size={18} color={theme.colors.foreground} />} onOpenChange={(open) => { if (!open) close(); }}>
    <Modal.Content><Body key={message.key} message={message} theme={theme} compact={layout.compact} close={close} /></Modal.Content>
  </Modal>;
}
