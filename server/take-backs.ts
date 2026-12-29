import type { Correction } from "../shared/contract.ts";
import { UNDO_MS } from "../shared/contract.ts";
import type { Corrections } from "./corrections.ts";

type Send = (c: Correction) => Promise<void>;

/** Holds a take-back for the Undo time and then tells the agent, whatever happens to the app it came from. */
export class TakeBacks {
  #corrections: Corrections; #send: Send; #failed: (c: Correction, why: string) => void;
  #timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** On its way to the agent: too late to undo. */
  #going = new Set<string>();
  constructor(corrections: Corrections, send: Send, failed: (c: Correction, why: string) => void) { this.#corrections = corrections; this.#send = send; this.#failed = failed; }

  /** What was held when Paseo or the plugin stopped goes out now, or when its time is over. */
  start() { for (const c of this.#corrections.list()) if (c.state === "pending") this.#arm(c); }
  stop() { for (const timer of this.#timers.values()) clearTimeout(timer); this.#timers.clear(); }

  async hold(c: Correction): Promise<Correction[]> {
    // The host's clock: the Undo time must not depend on the clock of a phone.
    const held = { ...c, state: "pending" as const, at: Date.now() };
    const list = await this.#corrections.save(held);
    if (!this.#timers.has(c.id) && !this.#going.has(c.id)) this.#arm(held);
    return list;
  }

  /** False when the agent was already told. */
  async undo(id: string): Promise<{ undone: boolean; corrections: Correction[] }> {
    const c = this.#corrections.list().find((x) => x.id === id);
    if (!c || c.state !== "pending" || this.#going.has(id)) return { undone: !c, corrections: this.#corrections.list() };
    clearTimeout(this.#timers.get(id)); this.#timers.delete(id);
    try { return { undone: true, corrections: await this.#corrections.remove(id) }; }
    catch (error) { this.#arm(c); throw error; }
  }

  #arm(c: Correction) { this.#timers.set(c.id, setTimeout(() => void this.#tell(c), Math.max(0, c.at + UNDO_MS - Date.now()))); }

  async #tell(c: Correction) {
    this.#timers.delete(c.id); this.#going.add(c.id);
    const { words: _words, behavior: _behavior, ...told } = c;
    try {
      // The same message id every time, so a restart halfway can't tell the agent twice.
      try { await this.#send(c); } catch (error) { await this.#corrections.remove(c.id); this.#failed(c, String((error as Error)?.message ?? error)); return; }
      await this.#corrections.save({ ...told, state: "sent" });
    } catch (error) { this.#failed(c, String((error as Error)?.message ?? error)); }
    finally { this.#going.delete(c.id); }
  }
}
