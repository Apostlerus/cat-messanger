# Kot

Kot is a peer-to-peer messenger for Windows, Linux and Android. There is no server with your messages: a chat is stored only on the devices of the people in it and travels between them directly, encrypted. The name is Russian for “cat”.

**[Download](https://github.com/Apostlerus/cat-messanger/releases/latest)** · [Release notes](docs/release-notes.en.md) · [Roadmap](docs/roadmap.en.md) · [Full documentation, in Russian](README.md)

![The Kot window: the chat list on the left, a chat with Alice on the right](docs/window.en.png)

## What it does

- **Chats for two and groups of up to 30:** replies, editing, deleting, reactions, search, stickers, your own GIFs, voice messages.
- **Photos and files:** up to 30 at once, up to 2 GB each.
- **Voice and video calls,** up to 10 people. A computer can share its screen.
- **Several devices for one person.** You add a device with a code or a QR code. If you lose one, you revoke it, and the keys of your chats change.
- **Saved:** notes, to-do lists, reminders and passwords that only your own devices have.
- **A bot for a group.** It reports from GitHub, Jira and your scripts, and passes messages on to people who are never online together.
- **English and Russian.**

Kot needs Windows 10 or 11, a 64-bit Ubuntu, Mint or Debian, or a phone with Android 10 or newer and an arm64 processor. After the first installation it updates itself.

## How it works

- **A chat is an [Autobase](https://github.com/holepunchto/autobase) with a [Hyperbee](https://github.com/holepunchto/hyperbee) view.** Every device writes to a log of its own. In a chat for two all devices agree on the order of messages, in a group one device keeps it.
- **People find each other through the public DHT** of [Hyperswarm](https://github.com/holepunchto/hyperswarm). You have an address instead of a phone number or an account.
- **Calls use WebRTC.** They are set up over the same encrypted connection as the chat.
- **Messages, files and keys are encrypted on disk** with XChaCha20-Poly1305. The key is protected by the system and, if you set one, by a passcode (Argon2id).
- **New versions come over the same network,** from other people's devices. Kot installs only those signed with the release key.
- **One core for all systems.** It runs in Node inside Electron on a computer and in [Bare](https://github.com/holepunchto/bare) inside a React Native app on a phone.

Kot is a personal project. It uses open libraries by Holepunch and is not connected with Holepunch or Keet.

## Before you rely on it

- **Nobody independent has audited its security yet.**
- **A message arrives when both people are online at the same time.** In a group any other member's device can pass it on.
- **There is no relay.** If two networks do not allow a direct connection, those people cannot reach each other.
- **The people you connect to can see your IP address.**
- **A name proves nothing.** Anyone can call themselves anything, only the address tells people apart.
- **A forgotten passcode cannot be recovered.**
- **The Windows installer is not signed,** so Windows may warn about an unknown publisher.
- **There is no version for macOS or iPhone.**

## Run it from source

You need Windows and Node 20.19 or newer.

```
npm install
npm start
```

The checks need Node 22: `npm run check` for the core, `npm run selftest` for the window. The code comments and most documents are in Russian.

## Licence

Kot has no licence yet: the code is open to read, but to use it in your own project you need the author's permission. The licences of third-party parts come with every build.
