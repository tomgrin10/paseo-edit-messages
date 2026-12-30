<img src="https://raw.githubusercontent.com/tomgrin10/paseo-edit-messages/main/assets/icon.png" width="80" height="80" alt="Edit Messages icon">

# Edit Messages

[![npm version](https://img.shields.io/npm/v/paseo-edit-messages?style=for-the-badge&color=cb3837)](https://www.npmjs.com/package/paseo-edit-messages)
[![npm downloads](https://img.shields.io/npm/dm/paseo-edit-messages?style=for-the-badge&color=cb3837)](https://www.npmjs.com/package/paseo-edit-messages)
[![Paseo](https://img.shields.io/badge/Paseo-%E2%89%A5%200.23.0-8A63D2?style=for-the-badge)](https://paseo.sh/plugins/tomgrin10/edit-messages)
[![License](https://img.shields.io/github/license/tomgrin10/paseo-edit-messages?style=for-the-badge&color=2563eb)](LICENSE)

**Edit a message you already sent to an agent, or take it back.**

The agent gets one short correction and goes on from there. The conversation is not rolled back, and your chat shows what you changed.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/media/edited-light.png">
  <img alt="A chat in Paseo. The message about the staging build is dimmed and marked Edited, and a small line below says: You edited your message, staging is crossed out and production stands next to it" src="docs/media/edited-dark.png">
</picture>

## Install

```sh
paseo plugin install npm:paseo-edit-messages
```

Or press Install on its [plugin page](https://paseo.sh/plugins/tomgrin10/edit-messages).

You need Paseo 0.23 or later on the machine Paseo runs on.

## Use

**On a computer.** Point at one of your messages. A pencil and a bin appear in its row, next to Paseo's own icons.

- **Edit** opens the message in a small box. Ctrl+Enter (⌘+Enter) sends the correction, Esc closes the box and keeps what you typed.
- **Take back** dims the message at once. You have six seconds to undo it; then the agent is told, even if you closed the app.

**On a phone.** A message has no pencil and bin of its own there. Type `/edit-last` to edit your last message, or `/take-back-last` to take it back. Once you edited a message, the two icons are under it on the phone too.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/media/phone-light.png">
  <img alt="Paseo on a phone. /edit is typed in the message box, and above it the command /edit-last, Edit my last message, is offered" src="docs/media/phone-dark.png" width="320">
</picture>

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
- When several people use one Paseo with their own accounts, a colleague's message counts as yours: it gets the icons too, and the agent is told "my message" when you correct it.
- Messages you spoke with Dictation work from Dictation 0.1.0-beta.15 on. Older ones don't get the icons.
- Messages sent from a pull request with Send to Paseo: the two commands work from Send to Paseo 2.10.2 on. The icons appear on its card once your Send to Paseo offers them. Only your own words are corrected; the pull request details around them still count.
- Not yet: messages from the command line, and the first message of an agent that Send to Paseo started. Paseo can't tell them from a plugin's own messages until those say that a person wrote them.
- If a Paseo update changes how a message is built, the two icons stay away and the commands keep working.
- Other plugins that draw messages keep working next to it. Tried with Chat Polish, RTL text, Slack for Paseo and Follow-up.

## Your data

Corrected messages are remembered in one file on the host, `plugin-data/edit-messages/corrections.json` in Paseo's home folder: which message, what you changed and when. Nothing else is stored and nothing leaves the host. When a chat is deleted, its corrections go at the next cleanup: when the plugin starts or any chat is archived.

## License

[MIT](LICENSE) © 2026 Tom Gringauz.
