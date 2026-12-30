import type { Correction } from "../shared/contract.ts";

/** A message a person sent, as found behind a row, in the history or in Paseo's queue. */
export interface Message {
  agentId: string;
  ids: string[];
  text: string;
  sentAt: number;
  files: string[];
  /** Still waiting in Paseo's queue under ids[0]: it can really be changed. */
  queued?: boolean;
  /** `text` is only what the person wrote themselves; the agent got more around it (a plugin's card shows that). */
  part?: boolean;
}
/** One line at the end of the chat for a few seconds, mostly to undo what is off screen. */
export interface Offer { agentId: string; label: string; undo?(): void }

export class Store {
  #saved: Correction[] = [];
  /** Ours, until the host's list has them. */
  #local = new Map<string, Correction>();
  #byId = new Map<string, Correction>();
  #latest = new Map<string, Correction>();
  #shape = "";
  #listeners = new Set<() => void>();
  #onRows: () => void = () => {};
  #hosts = new Map<string, string>();
  editing: Message | null = null;
  /** Never changed in place: the chat compares the list itself. */
  offers: readonly Offer[] = [];
  problem: { agentId: string; text: string } | null = null;

  subscribe = (listener: () => void) => { this.#listeners.add(listener); return () => { this.#listeners.delete(listener); }; };
  /** Called when a row starts or stops being ours, not when a mark only changes its words. */
  onRows(fn: () => void) { this.#onRows = fn; }

  get size() { return this.#byId.size; }
  all(): Correction[] { return [...this.#byId.values()]; }
  byId(id: string | undefined): Correction | undefined { return id === undefined ? undefined : this.#byId.get(id); }
  /** The newest correction of a message. */
  of(...ids: (string | undefined)[]): Correction | undefined { for (const id of ids) { const c = id === undefined ? undefined : this.#latest.get(id); if (c) return c; } return undefined; }

  setSaved(list: Correction[]) { this.#saved = list; this.#index(); }
  setLocal(id: string, correction: Correction | null) { if (correction) this.#local.set(id, correction); else this.#local.delete(id); this.#index(); }

  chatShown(agentId: string, hostId: string) { this.#hosts.set(agentId, hostId); }
  /** Whether this plugin's own host shows this chat. The same agent id on another host is another plugin's business. */
  ours(agentId: string, hostId: unknown): boolean { return this.#hosts.get(agentId) === hostId; }

  set(patch: Partial<Pick<Store, "editing" | "problem">>) { Object.assign(this, patch); this.#tell(); }
  offer(offer: Offer) { this.offers = [...this.offers, offer]; this.#tell(); }
  /** `now`: what it says instead, when it can't go yet. */
  settle(offer: Offer, now?: Offer) { if (!this.offers.includes(offer)) return; this.offers = this.offers.flatMap((o) => (o === offer ? (now ? [now] : []) : [o])); this.#tell(); }
  #tell() { for (const listener of [...this.#listeners]) listener(); }

  #index() {
    this.#byId = new Map([...this.#saved.map((c) => [c.id, c] as const), ...this.#local]);
    this.#latest = new Map();
    for (const c of [...this.#byId.values()].sort((a, b) => a.at - b.at)) for (const id of c.of) this.#latest.set(id, c);
    const shape = [...this.#byId.keys(), "|", ...this.#latest.keys()].sort().join(" ");
    const moved = shape !== this.#shape;
    this.#shape = shape;
    if (moved) this.#onRows();
    this.#tell();
  }
}
