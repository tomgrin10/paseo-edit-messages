# Edit Messages for Paseo

- **A wrong message is impossible**: icons and commands act only on a message that is surely the person's own. When not sure, no icons (`tests/row.test.ts`), and a command says why instead of picking an older message.
- **Whose words**: `shared/whose.ts`, one rule for icons and commands. A plugin that passes on a person's own words says so in the message id (`by-person:…`).
- **Nothing while nothing happens**: no timer, observer or scan in the app. One pointer and one focus listener. The timeline transformer exists only while there are corrections, because Paseo copies every chat item once any plugin has one.
- Icons are markup (`client/icons.ts`), never names: the first icon by name loads Paseo's whole catalog.
- The host decides about take-backs (`server/take-backs.ts`): it holds the Undo time and tells the agent. The app only asks.
- The host may do anything, a caller may not: every call checks that the caller can see that chat (`index.server.ts`).
- The words the agent gets are in `shared/words.ts` and approved. Don't reword them in passing.
- UI text: plain words. Colours from the theme only. Phone and desktop.

`npm run verify` checks types and runs all tests.

Never write an employer, colleague, customer, host name, work email or home path in code, tests, docs, pictures, commits or PRs. Invented names only.
