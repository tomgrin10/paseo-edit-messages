<img src="https://raw.githubusercontent.com/tomgrin10/paseo-edit-messages/main/assets/icon.png" width="80" height="80" alt="Changed my mind icon">

# Changed my mind

[![npm version](https://img.shields.io/npm/v/paseo-edit-messages?style=for-the-badge&color=cb3837)](https://www.npmjs.com/package/paseo-edit-messages)
[![npm downloads](https://img.shields.io/npm/dm/paseo-edit-messages?style=for-the-badge&color=cb3837)](https://www.npmjs.com/package/paseo-edit-messages)
[![Paseo](https://img.shields.io/badge/Paseo-%E2%89%A5%200.23.0-8A63D2?style=for-the-badge)](https://paseo.sh/plugins/tomgrin10/edit-messages)
[![License](https://img.shields.io/github/license/tomgrin10/paseo-edit-messages?style=for-the-badge&color=2563eb)](LICENSE)

**Edit and delete messages you already sent.**

The agent gets a short correction and goes on from there; the conversation is not rolled back. Your chat shows what you changed. Deleting is called **Take back**: the agent is told to ignore the message, but it can't unread it.

<p>
<picture>
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/tomgrin10/paseo-edit-messages/main/docs/media/edit-messages-hero-light.png">
  <img alt="A chat in Paseo. The message about the staging build is dimmed and marked Edited, and a small line below says: You edited your message, staging is crossed out and production stands next to it. The agent answers: Got it, production" src="https://raw.githubusercontent.com/tomgrin10/paseo-edit-messages/main/docs/media/edit-messages-hero.png">
</picture>
</p>

<sub>The chats in the pictures are invented.</sub>

## Install

```sh
paseo plugin install npm:paseo-edit-messages
```

Or press Install on its [plugin page](https://paseo.sh/plugins/tomgrin10/edit-messages).

You need Paseo 0.23 or later on the machine Paseo runs on.

## Use

**On a computer.** Point at one of your messages. A pencil and a bin appear in its row, next to Paseo's own icons.

<p>
<picture>
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/tomgrin10/paseo-edit-messages/main/docs/media/edit-messages-demo-light.gif">
  <img alt="The pencil opens a message in a small box, staging becomes production, and Send correction tells the agent, which starts the production deploy. Then the bin takes back a second message, and Undo stands below it" src="https://raw.githubusercontent.com/tomgrin10/paseo-edit-messages/main/docs/media/edit-messages-demo.gif">
</picture>
</p>

- **Edit** opens the message in a small box. Ctrl+Enter (⌘+Enter) sends the correction, Esc closes the box and keeps what you typed.
- **Take back** dims the message at once. You have six seconds to undo it; then the agent is told, even if you closed the app.

<p>
<picture>
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/tomgrin10/paseo-edit-messages/main/docs/media/edit-messages-take-back-light.png">
  <img alt="A message is dimmed. Below it stands Taken back, and next to it Undo" src="https://raw.githubusercontent.com/tomgrin10/paseo-edit-messages/main/docs/media/edit-messages-take-back.png">
</picture>
</p>

**On a phone.** A message has no pencil and bin of its own there. Type `/edit-last` to edit your last message, or `/take-back-last` to take it back. Once you edited a message, the two icons are under it on the phone too.

<p>
<picture>
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/tomgrin10/paseo-edit-messages/main/docs/media/edit-messages-phone-light.png">
  <img alt="Paseo on a phone. /edit is typed in the message box, and above it the command /edit-last, Edit my last message, is offered" src="https://raw.githubusercontent.com/tomgrin10/paseo-edit-messages/main/docs/media/edit-messages-phone.png" width="320">
</picture>
</p>

**With the keyboard.** Both commands work on a computer too, and Ctrl+Alt+↑ (⌘+⌥+↑) opens your last message; change the keys in **Settings → Shortcuts**.

## What the agent gets

For a small change:

> Correction to my message from 10:40 ("Deploy the new checkout build to staging and…"): I wrote "staging", I meant "production". The rest stays the same.

For a bigger one it gets the new text. For a message you took back it is told to ignore it and to say what it already did because of it. It does not undo work on its own.

- An agent that is working gets the correction the way it gets any message from you: your own setting for messages to a working agent decides. The phone app has no such setting, so from there it always goes in at once.
- A message that still waits in the queue is really changed or removed, and the agent never hears about it. Paseo can only add at the end of the queue, so if others were waiting behind it, the chat says that yours is now last.
- Pictures and files stay on the message.

## Good to know

- Only your own words can be corrected: typed in Paseo, on the computer or the phone, or sent later with Defer 4.3.7 or newer. Not what another agent, a schedule, Slack or a plugin wrote, also when it was sent in your name.
- When several people use one Paseo with their own accounts, only what you sent with yours counts as yours. A message that still waits in the queue doesn't say who sent it, so there you can correct it once the agent has it. Messages sent later with Defer or from a pull request with Send to Paseo carry no name either, so among several people they can't be corrected.
- Messages you spoke with Dictation work from Dictation 0.1.0-beta.15 on. Older ones don't get the icons.
- Messages sent from a pull request with Send to Paseo: the two commands work from Send to Paseo 2.10.2 on. The icons appear on its card from Send to Paseo 2.11 on. Only your own words are corrected; the pull request details around them still count.
- Not yet: messages from the command line, and the first message of an agent that Send to Paseo started. Paseo can't tell them from a plugin's own messages until those say that a person wrote them.
- If a Paseo update changes how a message is built, the two icons stay away and the commands keep working.
- Other plugins that draw messages keep working next to it. Tried with Chat Polish, RTL text, Slack for Paseo and Follow-up.

## Your data

Corrected messages are remembered in one file on the host, `plugin-data/edit-messages/corrections.json` in Paseo's home folder: which message, what you changed and when. Nothing else is stored and nothing leaves the host. When a chat is deleted, its corrections go at the next cleanup: when the plugin starts or any chat is archived.

## Development

```sh
npm ci
npm run verify
paseo plugin install .
```

<!-- other-plugins:start (generated from paseo-plugin-kit's other-plugins/plugins.mjs; refresh with `npm run readme:other-plugins`) -->

<!-- prettier-ignore-start -->

## Other plugins

| | Plugin | What it does |
| --- | --- | --- |
| <a href="https://paseo.sh/plugins/tomgrin10/attach-secrets"><img src="https://raw.githubusercontent.com/tomgrin10/paseo-attach-secrets/main/assets/icon.png" width="32" height="32" alt=""></a> | [Attach Secrets](https://paseo.sh/plugins/tomgrin10/attach-secrets) | Give an agent a key or password without pasting it into the chat. |
| <a href="https://paseo.sh/plugins/tomgrin10/defer"><img src="https://raw.githubusercontent.com/tomgrin10/paseo-defer/main/assets/icon.png" width="32" height="32" alt=""></a> | [Defer](https://paseo.sh/plugins/tomgrin10/defer) | Send a message to an agent later: after a delay, at a set time, or when your usage resets. |
| <a href="https://paseo.sh/plugins/tomgrin10/dictation"><img src="https://raw.githubusercontent.com/tomgrin10/paseo-dictation/main/assets/icon.png" width="32" height="32" alt=""></a> | [Dictation](https://paseo.sh/plugins/tomgrin10/dictation) | Dictate with a local model, and never lose a recording. |
| <a href="https://paseo.sh/plugins/tomgrin10/follow-up"><img src="https://raw.githubusercontent.com/tomgrin10/paseo-follow-up/main/assets/icon.png" width="32" height="32" alt=""></a> | [Follow-up](https://paseo.sh/plugins/tomgrin10/follow-up) | Every agent, one inbox: what all your agents need from you, ranked. |
| <a href="https://paseo.sh/plugins/tomgrin10/switcher"><img src="https://raw.githubusercontent.com/tomgrin10/paseo-switcher/main/assets/icon.png" width="32" height="32" alt=""></a> | [Navigator](https://paseo.sh/plugins/tomgrin10/switcher) | Back and forward through the workspaces, sessions and pages you visited. |
| <a href="https://paseo.sh/plugins/tomgrin10/voice"><img src="https://raw.githubusercontent.com/tomgrin10/paseo-by-voice/main/assets/icon.png" width="32" height="32" alt=""></a> | [Paseo by voice](https://paseo.sh/plugins/tomgrin10/voice) | Talk with one of your agents in the ChatGPT or Claude app, when your hands are busy. |
| <a href="https://paseo.sh/plugins/tomgrin10/slack"><img src="https://raw.githubusercontent.com/tomgrin10/paseo-slack/main/assets/icon.png" width="32" height="32" alt=""></a> | [Paseo for Slack](https://paseo.sh/plugins/tomgrin10/slack) | Write to your agents from Slack, and get their answers in the thread. |
| <a href="https://paseo.sh/plugins/tomgrin10/send-to-paseo"><img src="https://raw.githubusercontent.com/tomgrin10/send-to-paseo/main/plugin/assets/icon.png" width="32" height="32" alt=""></a> | [Send to Paseo](https://paseo.sh/plugins/tomgrin10/send-to-paseo) | Start an agent on the GitHub or Graphite pull request you're looking at. |
| <a href="https://paseo.sh/plugins/tomgrin10/smart-session"><img src="https://raw.githubusercontent.com/tomgrin10/paseo-smart-session/main/assets/icon.png" width="32" height="32" alt=""></a> | [Smart Session](https://paseo.sh/plugins/tomgrin10/smart-session) | See when your plan runs out, and let agents compact themselves at a safe point. |
| <a href="https://paseo.sh/plugins/tomgrin10/transcript-search"><img src="https://raw.githubusercontent.com/tomgrin10/paseo-transcript-search/main/assets/icon.png" width="32" height="32" alt=""></a> | [Transcript Search](https://paseo.sh/plugins/tomgrin10/transcript-search) | Find what was said in any past session, on every connected host. |
| <a href="https://paseo.sh/plugins/tomgrin10/transfer"><img src="https://raw.githubusercontent.com/tomgrin10/paseo-transfer/main/assets/icon.png" width="32" height="32" alt=""></a> | [Transfer](https://paseo.sh/plugins/tomgrin10/transfer) | Copy or move a workspace to another host, with its history and conversations. |
| <a href="https://paseo.sh/plugins/tomgrin10/vitals"><img src="https://raw.githubusercontent.com/tomgrin10/paseo-vitals/main/assets/icon.png" width="32" height="32" alt=""></a> | [Vitals](https://paseo.sh/plugins/tomgrin10/vitals) | CPU, RAM and disk meters, and how much memory each agent uses. |

<!-- prettier-ignore-end -->

<!-- other-plugins:end -->

## License

[MIT](LICENSE) © 2026 Tom Gringauz.
