import type { PluginServerContext } from "@getpaseo/plugin/server";
import { homedir } from "node:os";
import { join } from "node:path";
import { there } from "./server/chats.ts";
import { Corrections } from "./server/corrections.ts";
import { TakeBacks } from "./server/take-backs.ts";
import { correctionSchema, holdTakeBack, saveCorrection, undoTakeBack, watchCorrections, type Correction } from "./shared/contract.ts";

export default function contribute(server: PluginServerContext) {
  const log = (line: string) => console.error(`[edit-messages] ${line}`);
  const file = join(process.env.PASEO_HOME ?? join(homedir(), ".paseo"), "plugin-data", "edit-messages", "corrections.json");
  const store = new Corrections(file, (value) => { const parsed = correctionSchema.safeParse(value); return parsed.success ? parsed.data : null; }, log);
  const loaded = store.load();
  loaded.catch((error) => log(`could not load: ${String((error as Error)?.message ?? error)}`));

  const failures = new Set<(failed: { agentId: string; text: string }) => void>();
  const takeBacks = new TakeBacks(store,
    (c) => server.paseo.agents.ref(c.agentId).send(c.words ?? "Ignore my previous message.", { messageId: c.id, activeTurnBehavior: c.behavior ?? "steer" }),
    (c, why) => { log(`a take-back didn't reach its agent: ${why}`); for (const tell of failures) tell({ agentId: c.agentId, text: `Your message is not taken back: ${why}` }); });
  void loaded.then(() => takeBacks.start(), () => undefined);

  // The plugin itself may do anything on this host; a caller only with chats they can see themselves.
  type Caller = { paseo: typeof server.paseo };
  const sees = ({ paseo }: Caller, agentId: string) => there(paseo, agentId).catch(() => false);
  const own = async ({ paseo }: Caller, agentId: string) => {
    await loaded;
    const seen = await there(paseo, agentId).catch((error) => { throw new Error(`Paseo couldn't look up this chat: ${String((error as Error)?.message ?? error)}`); });
    if (!seen) throw new Error("This chat isn't there for you.");
  };

  /** Whether this is the only person here. When nobody can tell, a message without a name stays nobody's. */
  const alone = (accountId: string) => server.paseo.access.accounts.list().then(({ accounts }) => accounts.every((a) => a.service || a.id === accountId), (error) => { log(`could not look up the accounts: ${String((error as Error)?.message ?? error)}`); return false; });
  const people = new Set<() => void>();
  let unwatch = () => {};
  try { unwatch = server.paseo.access.accounts.observe(() => { for (const tell of people) tell(); }); } catch (error) { log(`could not watch the accounts: ${String((error as Error)?.message ?? error)}`); }

  server.handle(watchCorrections, async (_input, { push, signal, ...caller }) => {
    await loaded;
    const seen = new Map<string, Promise<boolean>>(), may = (id: string) => { if (!seen.has(id)) seen.set(id, sees(caller, id)); return seen.get(id)!; };
    const visible = async (list: Correction[]) => { const ok = await Promise.all(list.map((c) => may(c.agentId))); return list.filter((_, i) => ok[i]); };
    // One after the other, so an older list never arrives last.
    let tail: Promise<unknown> = Promise.resolve();
    const tell = (failed?: { agentId: string; text: string }) => { tail = tail.then(async () => { if (signal.aborted || (failed && !(await may(failed.agentId)))) return; await push({ corrections: await visible(store.list()), me: { accountId: caller.account.id, alone: await alone(caller.account.id) }, ...(failed ? { failed } : {}) }); }).catch(() => undefined); };
    const again = () => tell();
    tell(); failures.add(tell); people.add(again);
    const stop = store.watch(again);
    return () => { stop(); failures.delete(tell); people.delete(again); };
  });
  const answer = async (caller: Caller, list: Correction[]) => { const ids = [...new Set(list.map((c) => c.agentId))], ok = await Promise.all(ids.map((id) => sees(caller, id))); return list.filter((c) => ok[ids.indexOf(c.agentId)]); };
  server.handle(saveCorrection, async (correction, caller) => {
    await own(caller, correction.agentId);
    // Only the host decides about a take-back: an app can't mark one as told, or change one it holds.
    if (correction.kind !== "edit" || correction.state !== "sent") throw new Error("Only an edit that was sent can be saved.");
    return { corrections: await answer(caller, await store.save(correction)) };
  });
  server.handle(holdTakeBack, async (correction, caller) => { await own(caller, correction.agentId); return { corrections: await answer(caller, await takeBacks.hold({ ...correction, kind: "take-back" })) }; });
  server.handle(undoTakeBack, async ({ id }, caller) => {
    await loaded;
    const held = store.list().find((c) => c.id === id); if (held) await own(caller, held.agentId);
    const { undone, corrections } = await takeBacks.undo(id);
    return { undone, corrections: await answer(caller, corrections) };
  });

  // Paseo tells nobody when a chat is deleted, so look when one is archived and at the start. No timer; no corrections, no call.
  const sweep = () => void loaded.then(() => store.sweep(async (id) => !(await there(server.paseo, id)))).catch((error) => log(`cleaning up: ${String((error as Error)?.message ?? error)}`));
  sweep();
  server.addHook("agent.archive.after", async () => { sweep(); });
  return () => { unwatch(); takeBacks.stop(); };
}
