# Changed My Mind (`edit-messages`)

People see the name "Changed My Mind - Edit and delete messages" where a full name fits (manifest, README heading) and "Changed My Mind" everywhere else. The id, the npm package, the repository, the data folder and the commands stay `edit-messages`: installed copies hang on them. "Edit Messages" in `client/cards.ts` stays too, as other plugins carry that file unchanged.

- **A wrong message is impossible**: icons and commands act only on a message that is surely the person's own. When not sure, no icons (`tests/row.test.ts`), and a command says why instead of picking an older message.
- **Whose words**: `shared/whose.ts`, one rule for icons and commands: only an id Paseo's app makes (`msg_…`) or one that says so (`by-person:…`). The name on a message is not enough: plugins send in the person's name too, with a plain UUID. `tests/whose.test.ts` lists every known form; a new one goes there first.
- **Nothing while nothing happens**: no timer, observer or scan in the app. One pointer and one focus listener. The timeline transformer exists only while there are corrections, because Paseo copies every chat item once any plugin has one.
- Icons are markup (`client/icons.ts`), never names: the first icon by name loads Paseo's whole catalog.
- **Another plugin's card** (`client/cards.ts`): that file is an agreement, copied unchanged into plugins with a card. Any change to `Editor` or `Cards` bumps `VERSION`. A corrected message is drawn by its card or by us, never by nobody (`tests/cards.test.ts`).
- The host decides about take-backs (`server/take-backs.ts`): it holds the Undo time and tells the agent. The app only asks.
- **A chat is gone only when Paseo says "not found"**: `refresh()` also answers null for a living chat in a workspace without a project. Ask with `server/chats.ts` (`tests/chats.test.ts`); in doubt, keep the corrections.
- **A waiting message is never nowhere**: the changed one goes into the queue before the old one leaves it, and a taken-back one keeps its Undo until it is really back (`tests/waiting.test.ts`).
- The host may do anything, a caller may not: every call checks that the caller can see that chat (`index.server.ts`).
- The words the agent gets are in `shared/words.ts` and approved. Don't reword them in passing.
- UI text: plain words. Colours from the theme only. Phone and desktop.

`npm run verify` checks types and runs all tests.

Pictures and the film are in `docs/media/`, not in the npm package: the manifest names them as jsDelivr addresses pinned to a commit, so a new picture needs its own commit first.

`v<version>` on a commit of main publishes to npm (`.github/workflows/publish-npm.yml`, the steps are paseo-plugin-kit's): a version with `-beta.N` goes to npm's `latest` until the first stable, then to `beta`, an rc and its stable one need the same `release-notes/<X.Y.Z>.md`.

Never write an employer, colleague, customer, host name, work email or home path in code, tests, docs, pictures, commits or PRs. Invented names only.
