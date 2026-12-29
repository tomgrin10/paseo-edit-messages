import type { PluginServerContext } from "@getpaseo/plugin/server";
import { homedir } from "node:os";
import { join } from "node:path";
import { Corrections } from "./server/corrections.ts";
import { correctionSchema, removeCorrection, saveCorrection, watchCorrections } from "./shared/contract.ts";

export default function contribute(server: PluginServerContext) {
  const log = (line: string) => console.error(`[edit-messages] ${line}`);
  const file = join(process.env.PASEO_HOME ?? join(homedir(), ".paseo"), "plugin-data", "edit-messages", "corrections.json");
  const store = new Corrections(file, (value) => { const parsed = correctionSchema.safeParse(value); return parsed.success ? parsed.data : null; }, log);
  const loaded = store.load();
  loaded.catch((error) => log(`could not load: ${String((error as Error)?.message ?? error)}`));

  server.handle(watchCorrections, async (_input, { push, signal }) => {
    await loaded;
    if (signal.aborted) return () => {};
    void push({ corrections: store.list() });
    return store.watch((corrections) => void push({ corrections }));
  });
  server.handle(saveCorrection, async (correction) => { await loaded; return { corrections: await store.save(correction) }; });
  server.handle(removeCorrection, async ({ id }) => { await loaded; return { corrections: await store.remove(id) }; });

  // Paseo tells nobody when a chat is deleted, so look when one is archived and at the start. No timer; no corrections, no call.
  const sweep = () => void loaded.then(() => store.sweep(async (id) => (await server.paseo.agents.ref(id).refresh()) === null)).catch((error) => log(`cleaning up: ${String((error as Error)?.message ?? error)}`));
  sweep();
  server.addHook("agent.archive.after", async () => { sweep(); });
  return () => {};
}
