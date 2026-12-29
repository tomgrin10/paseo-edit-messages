import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import type { Correction } from "../shared/contract.ts";

type Parse = (value: unknown) => Correction | null;

/** The corrections of this host in one small file. Written whole or not at all; nothing is written when nothing changed. */
export class Corrections {
  #path: string; #parse: Parse; #log: (line: string) => void;
  #list: Correction[] = [];
  #listeners = new Set<(list: Correction[]) => void>();
  #tail: Promise<unknown> = Promise.resolve();

  constructor(path: string, parse: Parse, log: (line: string) => void) { this.#path = path; this.#parse = parse; this.#log = log; }

  async load(): Promise<void> {
    let raw: string;
    try { raw = await readFile(this.#path, "utf8"); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return; throw error; }
    try {
      const rows = (JSON.parse(raw) as { corrections: unknown[] }).corrections;
      this.#list = rows.map(this.#parse).filter((c) => c !== null);
      if (this.#list.length !== rows.length) this.#log(`left out ${rows.length - this.#list.length} corrections it could not read`);
    } catch {
      const aside = `${this.#path}.unreadable-${Date.now()}`;
      await rename(this.#path, aside);
      this.#log(`could not read the saved corrections; kept them as ${aside}`);
    }
  }

  list(): Correction[] { return this.#list; }
  watch(listener: (list: Correction[]) => void): () => void { this.#listeners.add(listener); return () => { this.#listeners.delete(listener); }; }
  save(correction: Correction): Promise<Correction[]> { return this.#change((l) => l.some((c) => c.id === correction.id && c.agentId !== correction.agentId) ? l : [...l.filter((c) => c.id !== correction.id), correction]); }
  remove(id: string): Promise<Correction[]> { return this.#change((l) => l.filter((c) => c.id !== id)); }

  /** Forgets the corrections of chats that are gone for good. `gone` answers only for sure: an archived chat, or an error, keeps them. */
  async sweep(gone: (agentId: string) => Promise<boolean>): Promise<void> {
    const lost = new Set<string>();
    for (const id of new Set(this.#list.map((c) => c.agentId))) if (await gone(id).catch(() => false)) lost.add(id);
    if (lost.size) await this.#change((l) => l.filter((c) => !lost.has(c.agentId)));
  }

  #change(next: (list: Correction[]) => Correction[]): Promise<Correction[]> {
    const run = this.#tail.then(async () => {
      const list = next(this.#list);
      if (JSON.stringify(list) === JSON.stringify(this.#list)) return this.#list;
      await this.#write(list);
      this.#list = list;
      for (const listener of this.#listeners) listener(list);
      return list;
    });
    this.#tail = run.catch(() => undefined);
    return run;
  }

  async #write(corrections: Correction[]): Promise<void> {
    await mkdir(dirname(this.#path), { recursive: true, mode: 0o700 });
    const temporary = `${this.#path}.${randomUUID().slice(0, 8)}.tmp`;
    try {
      const file = await open(temporary, "wx", 0o600);
      try { await file.writeFile(JSON.stringify({ version: 1, corrections })); await file.sync(); } finally { await file.close(); }
      await rename(temporary, this.#path);
    } catch (error) { await rm(temporary, { force: true }).catch(() => undefined); throw error; }
  }
}
