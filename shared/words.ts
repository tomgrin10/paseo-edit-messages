// The exact words the agent gets. One short message, never a wall of text.

const QUOTE = 48;

/** The start of a message on one line, cut at a word. */
export function firstWords(text: string, max = QUOTE): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max + 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : line.slice(0, max)).replace(/[\s.,;:!?]+$/, "")}…`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** 10:40 today, "28 Dec, 10:40" on any other day. */
export function sentAt(at: Date, now: Date): string {
  const time = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  if (at.toDateString() === now.toDateString()) return time;
  return `${at.getDate()} ${at.toLocaleString("en-GB", { month: "short" })}, ${time}`;
}

let clock: { time: Intl.DateTimeFormat; day: Intl.DateTimeFormat } | null = null;

/** The same moment as a person sees it, in their own clock (9:00 AM or 09:00), like the time under the message. */
export function shownTime(at: Date, now: Date): string {
  // Building a formatter costs a hundred times more than using one, and every mark on screen asks.
  clock ??= { time: new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }), day: new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }) };
  const time = clock.time.format(at);
  return at.toDateString() === now.toDateString() ? time : `${clock.day.format(at)}, ${time}`;
}

export interface SmallChange { from: string; to: string }

/**
 * The one run of words that differs, when that says it all: something was replaced, both sides are short, most of the
 * message stayed, and the old words appear once, so "I wrote X" can only mean one place.
 */
export function smallChange(before: string, after: string): SmallChange | null {
  const a = before.trim().split(/\s+/), b = after.trim().split(/\s+/);
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const from = a.slice(head, a.length - tail), to = b.slice(head, b.length - tail);
  if (!from.length || !to.length || from.length > 4 || to.length > 4 || head + tail < 3) return null;
  const phrase = from.join(" ");
  if (` ${a.join(" ")} `.split(` ${phrase} `).length !== 2) return null;
  const strip = (s: string) => s.replace(/[.,;:!?]+$/, "");
  return { from: strip(phrase), to: strip(to.join(" ")) };
}

/** `before`: what the agent goes by now, when the message was edited already. `part`: these are only the person's own words in it. */
export interface Original { text: string; before?: string; sentAt: Date; files?: readonly string[]; part?: boolean }

function which(message: Original, now: Date): string {
  const words = firstWords(message.text);
  return `my message from ${sentAt(message.sentAt, now)}${words ? ` ("${words}")` : ""}`;
}

function filesLine(files: readonly string[] | undefined): string {
  if (!files?.length) return "";
  return files.length === 1 ? ` The file on it still counts: ${files[0]}.` : ` The files on it still count: ${files.join(", ")}.`;
}

export function editWords(message: Original, next: string, now: Date): string {
  const change = smallChange(message.before ?? message.text, next);
  if (change) return `Correction to ${which(message, now)}: I wrote "${change.from}", I meant "${change.to}". The rest stays the same.${filesLine(message.files)}`;
  return `Correction to ${which(message, now)}.${message.part ? " Only my own words change; the rest of that message still counts." : ""}${filesLine(message.files)} Use this instead:\n\n${next.trim()}`;
}

export function takeBackWords(message: Original, now: Date): string {
  const files = message.files?.length ? ` That includes the ${message.files.length === 1 ? "file" : "files"} on it: ${message.files.join(", ")}.` : "";
  return `Ignore ${which(message, now)}.${files} If you already did something because of it, tell me what.`;
}
