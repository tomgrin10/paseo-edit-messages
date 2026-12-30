import { UNDO_MS, type Behavior, type Correction } from "../shared/contract.ts";
import { editWords, shownTime, smallChange, takeBackWords } from "../shared/words.ts";
import { askedBy, BY_PERSON, isYours, isYoursWaiting, type Me } from "../shared/whose.ts";
import type { Message, Offer, Store } from "./store.ts";

export interface QueueItem { id: string; text: string; enqueuedAt: string; attachments?: unknown[]; sender: { kind: string }; state: string; providerSwitch?: { provider: string; model?: string | null; modeId?: string | null; thinkingOptionId?: string | null; providerOptions?: Record<string, unknown> } }
/** The few calls to Paseo and to our host part, so tests can stand in for them. */
export interface Host {
  send(agentId: string, text: string, options: { messageId: string; activeTurnBehavior: Behavior; attachments?: unknown[]; providerSwitch?: unknown }): Promise<void>;
  tail(agentId: string): Promise<{ timestamp: string; item: { type: string; callId?: string; name?: string; text?: string; messageId?: string; clientMessageId?: string; images?: { fileName: string }[]; author?: unknown } }[]>;
  queue(agentId: string): Promise<QueueItem[]>;
  withdraw(agentId: string, id: string): Promise<QueueItem | null>;
  save(correction: Correction): Promise<Correction[]>;
  /** The host holds a take-back for the Undo time and tells the agent itself. */
  hold(correction: Correction): Promise<Correction[]>;
  undo(id: string): Promise<{ undone: boolean; corrections: Correction[] }>;
  behavior(): Behavior;
  /** Null until the host has said it. */
  me(): Me | null;
  /** The person's own words, when another plugin draws this message as its card. */
  cardWords(message: { text: string; clientMessageId?: string }): string | null;
}

const newId = () => globalThis.crypto?.randomUUID?.() ?? `edit-messages-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const SENDING = "Paseo is sending this message right now. Try again in a moment.";
const NOT_YOURS = {
  agent: "The last message here came from another agent, so there is nothing of yours to correct.",
  schedule: "The last message here came from a schedule, so there is nothing of yours to correct.",
  plugin: "The last message here came in through a plugin, so there is nothing of yours to correct.",
  person: "The last message here was written by someone else, so there is nothing of yours to correct.",
};
const LAST_IN_LINE = "Your waiting message is now last in line";
/** A waiting message that is being changed: what it was, and every text it got since, oldest first. */
interface Changing { item: QueueItem; tries: { id: string; text: string }[] }

/** How a waiting message goes into the queue again: with its files and its provider switch. Paseo only adds at the end. */
function again(item: QueueItem) {
  const s = item.providerSwitch;
  return { activeTurnBehavior: "queue" as const, ...(item.attachments?.length ? { attachments: item.attachments } : {}),
    ...(s ? { providerSwitch: { provider: s.provider, ...(s.model ? { model: s.model } : {}), ...(s.modeId ? { modeId: s.modeId } : {}), ...(s.thinkingOptionId ? { thinkingOptionId: s.thinkingOptionId } : {}), ...(s.providerOptions ? { options: s.providerOptions } : {}) } } : {}) };
}
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class Actions {
  #store: Store; #host: Host;
  /** Take-backs on their way to the host. An Undo waits for that, so it can't arrive first. */
  #holding = new Map<string, Promise<void>>();
  /** Waiting messages that are being changed, under every id they have in the queue meanwhile. */
  #changing = new Map<string, Changing>();
  constructor(store: Store, host: Host) { this.#store = store; this.#host = host; }

  /** The text the agent goes by now: the newest edit of it, or the message itself. */
  current(m: Message): string {
    const c = this.#store.of(...m.ids), text = c?.kind === "edit" ? c.text ?? m.text : m.text;
    // An edit from before the card was there can hold the whole message.
    return m.part ? this.#words(m.ids, text) ?? text : text;
  }
  #words(ids: string[], text: string): string | null { return this.#host.cardWords({ text, clientMessageId: ids.find((id) => id.startsWith(BY_PERSON)) }); }
  /** A message that another plugin shows as its card is only the person's own words in it. */
  #own(m: Message): Message { const words = this.#words(m.ids, m.text); return words === null ? m : { ...m, text: words, part: true }; }

  async edit(m: Message, next: string): Promise<void> {
    if (m.queued) {
      const left = await this.#change(m, next);
      // Null: changed. The same text: an earlier try got through after all.
      if (!left || left.text.trim() === next.trim()) return;
      // The box held the whole message. When more than the person's own words changed, the agent gets the whole one again.
      const own = this.#own(left), words = own.part ? this.#words(left.ids, next) : null;
      if (words !== null && words.trim() !== own.text.trim()) { m = own; next = words; } else m = left;
    }
    const id = newId(), before = this.current(m), part = m.part || this.#store.of(...m.ids)?.part, small = smallChange(before, next);
    const correction: Correction = { id, agentId: m.agentId, of: m.ids, kind: "edit", state: "sent", at: this.#now(m), sentAt: m.sentAt, text: next.trim(), ...small, files: m.files, ...(part ? { part } : {}) };
    const words = editWords({ text: m.text, before, sentAt: new Date(m.sentAt), files: m.files, part }, next, new Date());
    // Known before it is sent, so the correction never shows as a bubble of its own first.
    this.#store.setLocal(id, correction);
    try { await this.#host.send(m.agentId, words, { messageId: id, activeTurnBehavior: this.#host.behavior() }); }
    catch (error) { this.#store.setLocal(id, null); throw error; }
    await this.#keep(correction);
  }

  /** Dims the message at once and tells the agent when the Undo time is over. `offer`: also show the Undo at the end of the chat. */
  async takeBack(m: Message, offer = false): Promise<void> {
    if (m.queued) {
      const left = await this.#withdraw(m);
      if (!left) return;
      m = this.#own(left);
    }
    if (this.#store.of(...m.ids)?.kind === "take-back") return;
    const words = takeBackWords({ text: m.text, sentAt: new Date(m.sentAt), files: m.files }, new Date());
    const correction: Correction = { id: newId(), agentId: m.agentId, of: m.ids, kind: "take-back", state: "pending", at: this.#now(m), sentAt: m.sentAt, files: m.files, words, behavior: this.#host.behavior() };
    this.#store.setLocal(correction.id, correction);
    const line = offer ? this.#offer(m.agentId, `Message from ${shownTime(new Date(m.sentAt), new Date())} taken back`, () => void this.undo(correction.id)) : null;
    if (line) this.#lines.set(correction.id, line);
    const holding = this.#host.hold(correction).then((list) => this.#store.setSaved(list));
    this.#holding.set(correction.id, holding.catch(() => undefined));
    try { await holding; }
    catch (error) { this.#unline(correction.id); throw new Error(`Your message is not taken back: ${reason(error)}`); }
    finally { this.#holding.delete(correction.id); this.#store.setLocal(correction.id, null); }
  }

  async undo(id: string): Promise<void> {
    const correction = this.#store.byId(id);
    if (!correction) return;
    this.#unline(id);
    try {
      await this.#holding.get(id);
      const { undone, corrections } = await this.#host.undo(id);
      this.#store.setSaved(corrections);
      if (!undone) this.#problem(correction.agentId, "Too late to undo: the agent already knows.");
    } catch (error) { this.#problem(correction.agentId, `Undo didn't reach Paseo: ${reason(error)}`); }
  }

  /** The host's list, on every change and after a reconnect. */
  received(list: Correction[], failed?: { agentId: string; text: string }): void {
    this.#store.setSaved(list);
    if (failed) this.#problem(failed.agentId, failed.text);
  }

  /** The newest message here, when it is yours. Whoever else wrote it, say so: never reach past it to an older one. */
  async last(agentId: string): Promise<Message | null> {
    const me = this.#host.me();
    if (!me) throw new Error("I don't know yet who you are here. Try again in a moment.");
    const waiting = (await this.#host.queue(agentId)).filter((q) => (q.sender.kind === "user" || q.sender.kind === "agent_message") && !this.#store.byId(q.id)).at(-1);
    if (waiting) {
      if (waiting.sender.kind === "agent_message") throw new Error(NOT_YOURS.agent);
      if (waiting.state !== "queued") throw new Error(SENDING);
      if (!isYoursWaiting(waiting.id, me)) throw new Error("The last message is still waiting, and I can't tell whether you wrote it. Try again when the agent has it.");
      return { agentId, ids: [waiting.id], text: waiting.text, sentAt: Date.parse(waiting.enqueuedAt), files: [], queued: true };
    }
    for (const { item, timestamp } of [...await this.#host.tail(agentId)].reverse()) {
      const asked = askedBy(item);
      if (asked) throw new Error(NOT_YOURS[asked]);
      if (item.type !== "user_message") continue;
      const ids = [...new Set([item.messageId, item.clientMessageId].filter((id) => id !== undefined))];
      if (ids.some((id) => this.#store.byId(id))) continue;
      if (!isYours(item, me)) throw new Error(isYours(item, { ...me, accountId: (item.author as { accountId?: string } | undefined)?.accountId ?? "" }) ? NOT_YOURS.person : NOT_YOURS.plugin);
      return ids.length ? this.#own({ agentId, ids, text: item.text ?? "", sentAt: Date.parse(timestamp), files: (item.images ?? []).map((i) => i.fileName || "image") }) : null;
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

  /** Now, but never before the correction it replaces: the clocks of the app and the host can differ. */
  #now(m: Message): number { return Math.max(Date.now(), (this.#store.of(...m.ids)?.at ?? 0) + 1); }

  #problem(agentId: string, text: string) { this.#store.set({ problem: { agentId, text } }); }

  /** Goes away by itself after the Undo time. */
  #offer(agentId: string, label: string, undo?: () => void): Offer {
    const offer: Offer = { agentId, label, ...(undo ? { undo } : {}) };
    this.#store.offer(offer);
    setTimeout(() => this.#store.settle(offer), UNDO_MS);
    return offer;
  }
  /** The Undo line of a take-back the host holds. */
  #lines = new Map<string, Offer>();
  #unline(id: string) { const line = this.#lines.get(id); if (line) this.#store.settle(line); this.#lines.delete(id); }

  async #keep(correction: Correction) {
    this.#store.setLocal(correction.id, correction);
    try {
      this.#store.setSaved(await this.#host.save(correction)); this.#store.setLocal(correction.id, null);
    } catch (error) { this.#problem(correction.agentId, `The agent has the correction, but its mark won't survive a reload: ${reason(error)}`); }
  }

  /**
   * Changes a message that still waits. The new one goes in first and the old one comes out after it, so wherever this
   * stops the message is in the queue, at worst twice; doing it again picks up there. Null when done, or the message as the agent got it.
   */
  async #change(m: Message, next: string): Promise<Message | null> {
    const { agentId } = m, text = next.trim() || next, before = this.#changing.get(m.ids[0]);
    const list = await this.#host.queue(agentId), ids = before?.tries.map((t) => t.id) ?? [m.ids[0]];
    const waiting = list.filter((q) => ids.includes(q.id));
    if (waiting.some((q) => q.state !== "queued")) throw new Error(SENDING);
    if (!waiting.length) return this.#left(m, ids);
    const now: Changing = before ?? { item: waiting[0], tries: [{ id: m.ids[0], text: waiting[0].text }] };
    let put = now.tries.at(-1)!;
    if (put.text !== text) { put = { id: BY_PERSON + newId(), text }; now.tries.push(put); this.#changing.set(put.id, now); }
    this.#changing.set(m.ids[0], now);
    // The same id every time, so Paseo takes a message it already has only once.
    if (put.id !== m.ids[0] && !waiting.some((q) => q.id === put.id)) await this.#host.send(agentId, text, { ...again(now.item), messageId: put.id });
    const others = now.tries.filter((t) => t !== put), out: string[] = [];
    try { for (const t of others) if (await this.#host.withdraw(agentId, t.id)) out.push(t.id); }
    catch (error) { throw new Error(`Your new text is in the queue, but the old one may still be there too. Save again to finish. ${reason(error)}`); }
    // One that neither came out now nor in an earlier try went to the agent meanwhile.
    if (others.some((t) => !out.includes(t.id))) {
      const left = await this.#find(agentId, others.map((t) => t.id));
      if (left) {
        const unsent = await this.#host.withdraw(agentId, put.id);
        this.#settle(now);
        // Both went out: the newer text came last, so the agent already goes by it.
        return unsent ? { ...left, agentId } : null;
      }
      if (others.some((t) => waiting.some((q) => q.id === t.id) && !out.includes(t.id))) throw new Error(SENDING);
    }
    this.#settle(now);
    if (list.some((q) => !ids.includes(q.id) && Date.parse(q.enqueuedAt) > Date.parse(now.item.enqueuedAt))) this.#offer(agentId, LAST_IN_LINE);
    return null;
  }

  /** Takes a waiting message out of the queue and offers it back. Null when done, or the message as the agent got it. */
  async #withdraw(m: Message): Promise<Message | null> {
    const changing = this.#changing.get(m.ids[0]), ids = changing?.tries.map((t) => t.id) ?? [m.ids[0]];
    // Known before it leaves: when the answer gets lost, this is all there is of it.
    const waiting = (await this.#host.queue(m.agentId)).filter((q) => ids.includes(q.id));
    if (waiting.some((q) => q.state !== "queued")) throw new Error(SENDING);
    const item = waiting.at(-1);
    if (!item) return this.#left(m, ids);
    let out = 0;
    try { for (const q of waiting) if (await this.#host.withdraw(m.agentId, q.id)) out++; }
    catch { this.#takenOut(m.agentId, item, ids, "Paseo didn't answer, so your waiting message may be taken back"); return null; }
    if (!out) return this.#left(m, ids);
    if (changing) this.#settle(changing);
    this.#takenOut(m.agentId, item, ids);
    return null;
  }

  /** The Undo of a waiting message. It stays until the message is really back: only here is what it said, with its files and its provider switch. */
  #takenOut(agentId: string, item: QueueItem, ids: string[], unsure?: string) {
    const id = BY_PERSON + newId(); let busy = false, line: Offer;
    const undo = async () => {
      if (busy) return;
      busy = true;
      // From here on it doesn't go away by itself.
      const kept: Offer = { agentId, label: "Putting your waiting message back…" };
      this.#store.settle(line, kept); line = kept;
      try {
        const list = await this.#host.queue(agentId);
        const there = list.some((q) => ids.includes(q.id) || q.id === id) || (unsure !== undefined && (await this.#find(agentId, ids)) !== null);
        if (!there) await this.#host.send(agentId, item.text, { ...again(item), messageId: id });
        this.#store.settle(line);
        if (!there && list.some((q) => Date.parse(q.enqueuedAt) > Date.parse(item.enqueuedAt))) this.#offer(agentId, LAST_IN_LINE);
      } catch (error) {
        const retry: Offer = { agentId, label: "Your waiting message isn't back yet", undo: () => void undo() };
        this.#store.settle(line, retry); line = retry; busy = false;
        this.#problem(agentId, `Your message couldn't be put back: ${reason(error)}. Press Undo again.`);
      }
    };
    if (unsure) { line = { agentId, label: unsure, undo: () => void undo() }; this.#store.offer(line); }
    else line = this.#offer(agentId, "Waiting message taken back", () => void undo());
  }

  #settle(changing: Changing) { for (const [id, c] of [...this.#changing]) if (c === changing) this.#changing.delete(id); }

  /** It left the queue while the box was open: the message as the agent got it. */
  async #left(m: Message, ids: string[]): Promise<Message> {
    const left = await this.#find(m.agentId, ids);
    if (!left) throw new Error(SENDING);
    const changing = this.#changing.get(m.ids[0]);
    if (changing) this.#settle(changing);
    return left;
  }

  /** The newest of these messages in the chat, by its id only. */
  async #find(agentId: string, ids: string[]): Promise<Message | null> {
    const entry = (await this.#host.tail(agentId)).findLast(({ item }) => item.type === "user_message" && ids.some((id) => item.messageId === id || item.clientMessageId === id));
    if (!entry) return null;
    const { item } = entry, known = [ids.find((id) => item.messageId === id || item.clientMessageId === id), item.messageId, item.clientMessageId];
    return { agentId, ids: [...new Set(known.filter((id) => id !== undefined))], text: item.text ?? "", sentAt: Date.parse(entry.timestamp), files: (item.images ?? []).map((i) => i.fileName || "image") };
  }
}
