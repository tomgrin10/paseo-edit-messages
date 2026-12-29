import type { Correction } from "../shared/contract.ts";
import { editWords, shownTime, smallChange, takeBackWords } from "../shared/words.ts";
import type { Message, Store } from "./store.ts";

export const UNDO_MS = 6000;
/** How much later another app sends a take-back whose own app went away. Both use the same id, so Paseo takes it once. */
const RESCUE_MS = 5000;
type Behavior = "steer" | "interrupt" | "queue";

export interface QueueItem { id: string; text: string; enqueuedAt: string; attachments?: unknown[]; sender: { kind: string }; state: string; providerSwitch?: { provider: string; model?: string | null; modeId?: string | null; thinkingOptionId?: string | null; providerOptions?: Record<string, unknown> } }
/** The few calls to Paseo and to our host part, so tests can stand in for them. */
export interface Host {
  send(agentId: string, text: string, options: { messageId: string; activeTurnBehavior: Behavior; attachments?: unknown[]; providerSwitch?: unknown }): Promise<void>;
  tail(agentId: string): Promise<{ timestamp: string; item: { type: string; text?: string; messageId?: string; clientMessageId?: string; images?: { fileName: string }[] } }[]>;
  queue(agentId: string): Promise<QueueItem[]>;
  withdraw(agentId: string, id: string): Promise<QueueItem | null>;
  save(correction: Correction): Promise<Correction[]>;
  remove(id: string): Promise<Correction[]>;
  behavior(): Behavior;
}

const newId = () => globalThis.crypto?.randomUUID?.() ?? `edit-messages-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class Actions {
  #store: Store; #host: Host;
  #timers = new Map<string, ReturnType<typeof setTimeout>>();
  #mine = new Set<string>();
  /** Not on the host yet, so missing from its list means nothing. */
  #unsaved = new Set<string>();
  constructor(store: Store, host: Host) { this.#store = store; this.#host = host; }

  /** The text the agent goes by now: the newest edit of it, or the message itself. */
  current(m: Message): string { const c = this.#store.of(...m.ids); return c?.kind === "edit" ? c.text ?? m.text : m.text; }

  async edit(m: Message, next: string): Promise<void> {
    if (m.queued) {
      const item = await this.#host.withdraw(m.agentId, m.ids[0]);
      if (item) return this.#requeue(m.agentId, item, next);
      m = await this.#delivered(m);
    }
    const id = newId(), before = this.current(m), small = smallChange(before, next);
    const correction: Correction = { id, agentId: m.agentId, of: m.ids, kind: "edit", state: "sent", at: Date.now(), sentAt: m.sentAt, text: next.trim(), ...small, files: m.files };
    const words = editWords({ text: m.text, before, sentAt: new Date(m.sentAt), files: m.files }, next, new Date());
    // Known before it is sent, so the correction never shows as a bubble of its own first.
    this.#store.setLocal(id, correction);
    try { await this.#host.send(m.agentId, words, { messageId: id, activeTurnBehavior: this.#host.behavior() }); }
    catch (error) { this.#store.setLocal(id, null); throw error; }
    await this.#keep(correction);
  }

  /** Dims the message at once and tells the agent when the Undo time is over. `offer`: also show the Undo at the end of the chat. */
  async takeBack(m: Message, offer = false): Promise<void> {
    if (m.queued) {
      const item = await this.#host.withdraw(m.agentId, m.ids[0]);
      if (item) return this.#offer(m.agentId, "Waiting message taken back", () => void this.#requeue(m.agentId, item, item.text).catch((error) => this.#problem(m.agentId, `Your message couldn't be put back: ${reason(error)}`)));
      m = await this.#delivered(m);
    }
    if (this.#store.of(...m.ids)?.kind === "take-back") return;
    const words = takeBackWords({ text: m.text, sentAt: new Date(m.sentAt), files: m.files }, new Date());
    const correction: Correction = { id: newId(), agentId: m.agentId, of: m.ids, kind: "take-back", state: "pending", at: Date.now(), sentAt: m.sentAt, files: m.files, words };
    this.#mine.add(correction.id); this.#unsaved.add(correction.id);
    this.#store.setLocal(correction.id, correction);
    this.#arm(correction);
    if (offer) this.#offer(m.agentId, `Message from ${shownTime(new Date(m.sentAt), new Date())} taken back`, () => void this.undo(correction.id));
    // On the host at once: when this app closes now, another one, or this one next time, still tells the agent.
    await this.#keep(correction);
  }

  async undo(id: string): Promise<void> {
    const timer = this.#timers.get(id), correction = this.#store.byId(id);
    if (!timer || !correction) return;
    clearTimeout(timer); this.#timers.delete(id);
    this.#store.setLocal(id, null);
    this.#store.set({ offer: null });
    try { this.#store.setSaved(await this.#host.remove(id)); }
    catch (error) {
      // Still on the host, so it would go out after all: say so and carry on with it.
      this.#store.setLocal(id, correction); this.#arm(correction);
      this.#problem(correction.agentId, `Undo didn't reach Paseo: ${reason(error)}`);
    }
  }

  /** The host's list, on every change and after a reconnect. */
  received(list: Correction[]): void {
    for (const c of list) if (this.#store.byId(c.id) && !this.#timers.has(c.id)) this.#store.setLocal(c.id, null);
    this.#store.setSaved(list);
    const pending = new Set(list.filter((c) => c.state === "pending").map((c) => c.id));
    for (const c of list) if (c.state === "pending" && !this.#timers.has(c.id)) this.#arm(c);
    for (const [id, timer] of this.#timers) if (!pending.has(id) && !this.#unsaved.has(id)) { clearTimeout(timer); this.#timers.delete(id); }
  }

  /** The newest message a person sent this agent, a waiting one first. Never an older one instead. */
  async last(agentId: string): Promise<Message | null> {
    const waiting = (await this.#host.queue(agentId)).filter((q) => q.sender.kind === "user" && q.state === "queued" && !this.#store.byId(q.id)).at(-1);
    if (waiting) return { agentId, ids: [waiting.id], text: waiting.text, sentAt: Date.parse(waiting.enqueuedAt), files: [], queued: true };
    for (const { item, timestamp } of [...await this.#host.tail(agentId)].reverse()) {
      if (item.type !== "user_message") continue;
      const ids = [...new Set([item.messageId, item.clientMessageId].filter((id) => id !== undefined))];
      if (ids.some((id) => this.#store.byId(id))) continue;
      return ids.length ? { agentId, ids, text: item.text ?? "", sentAt: Date.parse(timestamp), files: (item.images ?? []).map((i) => i.fileName || "image") } : null;
    }
    return null;
  }

  async runOnLast(agentId: string, kind: "edit" | "take-back"): Promise<void> {
    try {
      const m = await this.last(agentId);
      if (!m) return this.#problem(agentId, "There is no message of yours here to correct.");
      if (this.#store.of(...m.ids)?.kind === "take-back") return this.#problem(agentId, "Your last message is already taken back.");
      if (kind === "edit") this.#store.set({ editing: m }); else await this.takeBack(m, true);
    } catch (error) { this.#problem(agentId, reason(error)); }
  }

  stop() { for (const timer of this.#timers.values()) clearTimeout(timer); this.#timers.clear(); }

  #problem(agentId: string, text: string) { this.#store.set({ problem: { agentId, text } }); }

  #offer(agentId: string, label: string, undo: () => void) {
    const offer = { agentId, label, undo: () => { if (this.#store.offer === offer) { this.#store.set({ offer: null }); undo(); } } };
    this.#store.set({ offer });
    setTimeout(() => { if (this.#store.offer === offer) this.#store.set({ offer: null }); }, UNDO_MS);
  }

  #arm(c: Correction) {
    const due = c.at + UNDO_MS + (this.#mine.has(c.id) ? 0 : RESCUE_MS) - Date.now();
    this.#timers.set(c.id, setTimeout(() => void this.#tellAgent(c), Math.max(0, due)));
  }

  async #tellAgent(c: Correction) {
    this.#timers.delete(c.id);
    try { await this.#host.send(c.agentId, c.words ?? "Ignore my previous message.", { messageId: c.id, activeTurnBehavior: this.#host.behavior() }); }
    catch (error) {
      this.#store.setLocal(c.id, null);
      await this.#host.remove(c.id).then((list) => this.#store.setSaved(list), () => undefined);
      return this.#problem(c.agentId, `Your message is not taken back: ${reason(error)}`);
    }
    const { words: _words, ...sent } = c;
    await this.#keep({ ...sent, state: "sent" });
  }

  async #keep(correction: Correction) {
    this.#store.setLocal(correction.id, correction);
    try {
      const list = await this.#host.save(correction);
      this.#unsaved.delete(correction.id);
      // Undone while this was on its way: the later removal is what counts.
      if (!this.#store.byId(correction.id)) return;
      this.#store.setSaved(list); this.#store.setLocal(correction.id, null);
    } catch (error) { this.#problem(correction.agentId, `The agent has the correction, but its mark won't survive a reload: ${reason(error)}`); }
  }

  /** Back into the queue with its new text, its files and its provider switch. If that fails the old one goes back. */
  async #requeue(agentId: string, item: QueueItem, text: string) {
    const s = item.providerSwitch;
    const options = { activeTurnBehavior: "queue" as const, ...(item.attachments?.length ? { attachments: item.attachments } : {}),
      ...(s ? { providerSwitch: { provider: s.provider, ...(s.model ? { model: s.model } : {}), ...(s.modeId ? { modeId: s.modeId } : {}), ...(s.thinkingOptionId ? { thinkingOptionId: s.thinkingOptionId } : {}), ...(s.providerOptions ? { options: s.providerOptions } : {}) } } : {}) };
    try { await this.#host.send(agentId, text.trim() || text, { ...options, messageId: newId() }); }
    catch (error) {
      if (text !== item.text) await this.#host.send(agentId, item.text, { ...options, messageId: newId() });
      throw error;
    }
  }

  /** It left the queue while the box was open: find it in the chat, by its id only. */
  async #delivered(m: Message): Promise<Message> {
    const entry = (await this.#host.tail(m.agentId)).find(({ item }) => item.type === "user_message" && (item.messageId === m.ids[0] || item.clientMessageId === m.ids[0]));
    if (!entry) throw new Error("Paseo is sending this message right now. Try again in a moment.");
    return { ...m, queued: false, ids: [...new Set([m.ids[0], entry.item.messageId, entry.item.clientMessageId].filter((id) => id !== undefined))], sentAt: Date.parse(entry.timestamp), files: (entry.item.images ?? []).map((i) => i.fileName || "image") };
  }
}
