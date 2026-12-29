// PROTOTYPE: corrections live in memory only. Step 2 keeps them on the host.
export interface Message { agentId: string; key: string; text: string; sentAt: number; files: string[] }
export type Mark =
  | { kind: "edited"; at: number; original: Message }
  | { kind: "taking-back"; at: number; original: Message }
  | { kind: "taken-back"; at: number; original: Message };
export interface Correction { kind: "edit" | "take-back"; sentAt: number; from?: string; to?: string; text?: string }

const marks = new Map<string, Mark>();
const corrections = new Map<string, Correction>();
const listeners = new Set<() => void>();
let editing: Message | null = null;
let pending: Message | null = null;
let redraw = () => {};

export const store = {
  mark: (key: string | undefined) => (key ? marks.get(key) : undefined),
  correction: (text: string) => corrections.get(text),
  editing: () => editing,
  /** A take-back started from a command: its message may be off screen, so Undo also shows at the end of the chat. */
  pending: () => pending,
  setPending(message: Message | null) { pending = message; listeners.forEach((l) => l()); },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
  onMarks(fn: () => void) { redraw = fn; },
  edit(message: Message | null) { editing = message; listeners.forEach((l) => l()); },
  setMark(key: string, mark: Mark | null) { if (mark) marks.set(key, mark); else marks.delete(key); redraw(); },
  addCorrection(words: string, c: Correction) { corrections.set(words, c); },
};
