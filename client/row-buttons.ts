// Until Paseo has a slot for this: two buttons in the hovered message's own row (web and desktop).
// One delegated listener. The message is read from the row's own React props, so it is that row's message or nothing.
import { BIN, drawn, PENCIL } from "./icons.ts";
import { isYours } from "../shared/whose.ts";
import type { Message } from "./store.ts";

const ROW = '[data-testid="user-message"]';
const TRAIL = '[data-testid="user-message-trailing-row"]';
const MARK = "data-edit-messages";

export interface RowProps { itemId?: unknown; serverId?: unknown; agentId?: unknown; messageId?: unknown; message?: unknown; timestamp?: unknown; sender?: unknown; isPending?: unknown; images?: unknown; attachments?: unknown }
interface Fiber { memoizedProps: unknown; return: Fiber | null; alternate: Fiber | null }
export type Read = { message: Message; hostId: unknown } | "not-yours" | "unknown";

interface ChatItem { id?: unknown; kind?: unknown; author?: unknown; clientMessageId?: unknown }
/** The chat item a row draws, from the list around it. The name arrives a moment after the message, so the copy that has it is the newer one. */
function chatItem(row: Fiber, id: string): ChatItem | null {
  let fiber = row.return;
  for (let up = 0; fiber && up < 16; up++, fiber = fiber.return) {
    const copies = [fiber.memoizedProps, fiber.alternate?.memoizedProps].map((p) => (p as { item?: ChatItem } | null | undefined)?.item).filter((item) => item?.id === id && item.kind === "user_message");
    if (copies.length) return copies.find((item) => item!.author) ?? copies[0]!;
  }
  return null;
}

/** The message behind a row, from that row's own React props. "unknown": the row is not built the way we know. */
export function readRow(row: object): Read {
  const key = Object.keys(row).find((k) => k.startsWith("__reactFiber$"));
  let fiber = key ? (row as Record<string, Fiber | null>)[key] : null;
  for (let up = 0; fiber && up < 12; up++, fiber = fiber.return) {
    let p = fiber.memoizedProps as RowProps | null;
    if (!p || typeof p !== "object" || !("itemId" in p) || !("message" in p)) continue;
    // React keeps two copies of a row, and this one can be the one before. When they tell of different messages, neither counts.
    const other = fiber.alternate?.memoizedProps as RowProps | null | undefined;
    if (other && (other.itemId !== p.itemId || other.message !== p.message || other.agentId !== p.agentId)) return "not-yours";
    // The same message twice: a message that was sent never goes back to being on its way, so the copy that says so is the older one.
    if (other && (p.isPending || p.messageId === undefined)) p = other;
    if (p.sender || p.isPending) return "not-yours";
    if (typeof p.message !== "string" || typeof p.timestamp !== "number" || typeof p.agentId !== "string" || typeof p.itemId !== "string") return "unknown";
    // Imported history can lack an id; a mark could not find its way back to it.
    if (typeof p.messageId !== "string") return "not-yours";
    // Who wrote it is on its chat item, a few steps up.
    const item = chatItem(fiber, p.itemId);
    if (!item) return "unknown";
    if (!isYours(item)) return "not-yours";
    const named = (list: unknown) => (Array.isArray(list) ? list : []).map((f: { fileName?: string; title?: string; path?: string }) => f?.fileName || f?.title || f?.path?.split("/").at(-1) || "file");
    return { hostId: p.serverId, message: { agentId: p.agentId, ids: [p.messageId], text: p.message, sentAt: p.timestamp, files: [...named(p.images), ...named(p.attachments)] } };
  }
  return "unknown";
}

export function startRowButtons(run: { ours(agentId: string, hostId: unknown): boolean; edit(m: Message): void; takeBack(m: Message): void }): () => void {
  if (typeof document === "undefined" || !matchMedia("(hover: hover)").matches) return () => {};
  let said = false;
  const readMessage = (row: Element): Message | null => {
    const read = readRow(row);
    if (read === "unknown") { if (!said) { said = true; console.warn("[edit-messages] This Paseo builds its message row in a way I don't know, so the edit and take back icons stay away. The commands still work."); } return null; }
    return read === "not-yours" || !run.ours(read.message.agentId, read.hostId) ? null : read.message;
  };
  let current: { row: Element; nodes: HTMLElement[] } | null = null;
  const clear = () => { current?.nodes.forEach((n) => n.remove()); current = null; };

  const show = (event: Event) => {
    const target = event.target as Element | null;
    const row = target?.closest?.(ROW) ?? null;
    if (!row || row === current?.row) return;
    clear();
    const trail = row.querySelector(TRAIL);
    const stamp = trail?.firstElementChild as HTMLElement | null;
    if (!trail || !stamp || trail.querySelector(`[${MARK}]`) || !readMessage(row)) return;
    const undo = trail.querySelector<HTMLElement>('[data-testid="rewind-menu-trigger"]');
    const icon = Number(undo?.querySelector("svg")?.getAttribute("width") ?? trail.querySelector("svg")?.getAttribute("width") ?? 16);
    const weight = trail.querySelector("svg [stroke-width], svg[stroke-width]")?.getAttribute("stroke-width") ?? "2";
    const button = (label: string, glyph: string, press: (m: Message) => void) => {
      const el = document.createElement("div");
      el.setAttribute(MARK, ""); el.setAttribute("role", "button"); el.setAttribute("tabindex", "0"); el.setAttribute("aria-label", label);
      el.innerHTML = drawn(glyph, icon, weight);
      const muted = getComputedStyle(stamp).color, strong = getComputedStyle(row.querySelector("[data-message-text]") ?? row).color;
      el.style.cssText = `display:flex;align-items:center;justify-content:center;padding:4px;cursor:pointer;color:${muted};position:relative;user-select:none`;
      const tip = document.createElement("div");
      tip.textContent = label; tip.setAttribute("role", "tooltip");
      const bubble = getComputedStyle(row.querySelector('[data-testid="user-message-trailing-row"]')!.previousElementSibling ?? row).backgroundColor;
      tip.style.cssText = `position:absolute;bottom:calc(100% + 8px);left:50%;transform:translateX(-50%);padding:4px 8px;border-radius:6px;white-space:nowrap;font:12px/16px ${getComputedStyle(stamp).fontFamily};color:${strong};background:${bubble};box-shadow:0 0 0 1px color-mix(in srgb, ${strong} 14%, transparent),0 4px 12px rgba(0,0,0,.25);pointer-events:none;opacity:0;transition:opacity .1s .25s;z-index:10`;
      el.append(tip);
      const on = (hot: boolean) => () => { el.style.color = hot ? strong : muted; tip.style.opacity = hot ? "1" : "0"; };
      el.addEventListener("pointerenter", on(true)); el.addEventListener("pointerleave", on(false));
      el.addEventListener("focus", on(true)); el.addEventListener("blur", on(false));
      // Read again at the press: a recycled row must never act on the message it showed before.
      const go = (e: Event) => { e.preventDefault(); e.stopPropagation(); const m = readMessage(row); if (m) press(m); };
      el.addEventListener("click", go);
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") go(e); });
      return el;
    };
    const nodes = [button("Edit message", PENCIL, run.edit), button("Take back message", BIN, run.takeBack)];
    stamp.after(...nodes);
    current = { row, nodes };
  };
  document.addEventListener("pointerover", show, { passive: true });
  document.addEventListener("focusin", show);
  return () => { document.removeEventListener("pointerover", show); document.removeEventListener("focusin", show); clear(); };
}
