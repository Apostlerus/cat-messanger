# What's new in Kot

At the top is a short list of what has appeared since 0.1.0. Below it is every version, newest first. The Russian text is in `release-notes.md`.

## If you have 0.1.0

0.1.0 does not update itself: updates over the network appeared in the next version, 0.2.0. So once you need to install the new version over the old one:

1. Close Kot.
2. To be safe, copy the folder `%LOCALAPPDATA%\kot-data` somewhere else: it holds your identity and your messages. To find it, paste `%LOCALAPPDATA%` into the address bar of File Explorer.
3. Run `Kot-Setup-0.13.0.exe`. The installer isn't signed, so Windows may say “Windows protected your PC”. If it does, click “More info” → “Run anyway”.

Kot opens by itself. Your identity, chats and all messages stay in place. The bottom of the ≡ menu should say “version 0.13.0”. From then on Kot updates itself: a bar saying “A new version is ready” appears at the top, click “Restart”.

Windows Firewall may ask about Kot once. Choose “Allow”.

## In short: what has appeared since 0.1.0

**Messages**
- Reply with a quote, edit your own message, delete: for yourself, for the other person or for everyone.
- Reactions: six cats for like, love, funny, wow, sad and thank you. They are large with a thick outline, so people with poor eyesight can see them too. You can put several on one message.
- Search through all messages in all chats at once. A click opens the chat at the message found.
- Search in the open chat: the magnifier in the header or Ctrl+F, “1 of 12”, arrows to move between matches, matches highlighted.
- You can see that your message has been read: the ✓✓ ticks change colour, and in a group the message menu says who read it and when. You can turn this off.
- “Saved” is a chat with yourself: notes, to-do lists, repeating reminders, passwords behind your passcode, and messages saved from other chats. On all your devices.
- “All”, “Personal” and “Groups” tabs above the chat list, and your own tabs such as “Work”, “Family” or “Unread”, made of chosen chats and tick boxes, on all your devices. A right-click chat menu and “Pin to top”, also on all your devices.
- Copy or save a picture: with the buttons on the open picture, by right-clicking it or from the message menu.
- Stickers: twenty-eight with the manul and forty-six with Busya. A click on a sticker opens its whole set (0.26.0).
- Links can be clicked, and below them you see what's on the page: its title and picture (0.26.0).
- Your own GIFs, from a conversation or a file, on all your devices. The smiley panel has three sections: “Emoji”, “Stickers” and “GIFs” (0.26.0).
- Your own stickers, from a file or taken from the ones people send you, on all your devices (0.30.0).
- Files up to 2 GB: with the paper clip, from the clipboard or dragged from File Explorer straight onto the chat. Pictures can be dragged too.
- 3D emoji instead of the Windows drawings, and an “ICQ style” section with 60 smileys, almost all animated. Type “:)” and the smiley is already in the input field.
- “Invite to Kot”: one invite for everyone, which you can send to many people at once. Whoever pastes it asks you for a chat, and the chat starts only if you agree (0.25.0).
- A QR code for your address, for a chat invite and for connecting a device. It can be read with the camera or from a picture.
- Drawings: the brush next to the input field opens a blank sheet with a brush, an eraser and a fill; “Draw on it” works on top of any picture. It is sent as an ordinary picture.
- Voice messages up to 15 minutes: click the microphone to record; you can listen at 1.5× and 2× speed.

**Profile**
- An avatar, which can be animated (GIF, WebP), a line about yourself and a status: “Online”, “Away”, “Busy”, “Do not disturb”.
- You can see whether the other person is online and, if not, when they last were. You can hide your own time.

**Look and settings**
- A settings window: profile, your devices, passcode, appearance, camera and microphone, sounds, all in one place.
- Four themes: light, dark, “Manul” and “Busya”, or the system default. A chat background: seven ready-made ones or your own picture.
- From 23 December to 9 January, a New Year look: string lights, snow and a manul in a Santa hat. You can turn it off (0.30.0).
- Windows notifications about messages, and for every chat a choice of what to be notified about: everything, only when you're called, or nothing (0.26.0).
- A sound for new messages, separate ringtones for calls and video calls, and a separate volume for each sound.
- The close button hides Kot in the tray, next to the clock: messages and calls keep arriving. The Kot icon is a manul with a red circle showing the number of unread messages. In the chat list, a chat with something new has a bold name and an envelope on its circle.

**Groups**
- Mentions: `@name`, `@all` to call everyone, `@here` to call those who are online (0.26.0).
- A bot: it brings messages from builds, GitHub and Jira into a group and passes the conversation to people who were offline. It is installed separately, on a machine that is always on (0.26.0).
- Group chats with up to 30 people: inviting, joining, leaving, removing, handing the group over. The person who runs the group can leave too: the group goes to a member who is online or, if nobody is, to the first one to appear. A group you have left can be deleted.
- Helpers for the person who runs the group: they invite people, remove members and change the name, even when that person is offline.

**Calls**
- One-to-one video calls.
- Group calls with up to 10 people: put one together from your chats or call straight from a group.
- Video in group calls, with the current speaker shown large.
- Sharing the screen or a single window, in one-to-one and group calls.
- The same calls on the phone, even a locked one (0.28.0).

**Updates and protection**
- Kot also runs on Linux: Ubuntu, Mint, Debian.
- Kot updates itself over the network, without a server. A new version is signed, and a broken one rolls back by itself. A new Electron, the program Kot runs in, arrives the same way.
- You can change a chat's key with a button, and when a device is revoked the key changes by itself: a revoked device can't read new messages.
- Windows Firewall asks about one program, Kot, and no longer about `bare.exe` as well.
- Kot has been examined through the eyes of an attacker with a modified copy of the program, and what was found has been fixed (0.24.2).

## By version

### 0.31.0 — 28 December 2026

- **Emoji and ICQ smileys are now on the phone too.** The smiley button next to the message field opens the same panel as on the computer: 343 emoji and 62 “ICQ style” smileys. They are pictures both in messages and in the message field itself: type `:)` and you see the smiley right away.
- **The phone has caught up with the computer in the rest too.** Search in a chat: the magnifier in its header. “Read by” and “Reactions”: in the message menu. Drawing: in the paperclip menu or on a ready picture. In “Settings”: sounds for messages and calls, the chat background, even your own from the gallery, the name of your device and revoking devices, and what was new in earlier versions. In a call Kot says if nobody can hear you or the other person turned the camera off.
- **On the phone you can copy a picture and paste it** into the message field. A GIF from the phone's keyboard goes there too.
- **Several photos and files at once,** up to 30, on the computer and on the phone. Pick them together, and on the computer you can also drag or paste them. They line up above the message field, and a cross removes the ones you don't need. Each goes as its own message, with your text as the caption of the first.
- **On the computer, what you attached doesn't get lost.** Enter won't send the text without a picture that is still being prepared. If something didn't go through, the attachments and the text come back to the message field, even if you are already in another chat, and Kot says why.
- **Two new smileys in “ICQ style”:** the shy one blushes and twirls a finger, the one in love wears pigtails and huge pink glasses and sends hearts. By hand: `*SHY*` and `*LOVE*`. Older versions show the code.
- **You can zoom photos.** On the phone, pinch or double-tap. On the computer, turn the mouse wheel: it brings the spot under the pointer closer. Move a zoomed photo with your finger or the mouse. Another double tap, or a click on the computer, shows the whole photo again.
- **“Share” from other apps.** On the phone you can hand a photo, file, text or link straight to a chat: “Share” → “Kot” → who gets it. Nothing goes by itself: everything waits in the message field until you tap “Send”.
- **You can set your avatar from the phone too:** your circle at the top left → “Choose a photo”. Move and zoom the picture under the circle. An animation up to 2 MB stays animated.
- **Tabs above the chat list can be set up on the phone too:** with the button at the end of their row, a long press on a tab, or “Add to tab…” in the chat menu. You can create your own, reorder them, and hide a ready-made one.
- **Someone removed from a group can no longer learn its new key.** This could happen if they were removed right after joining. If it did in your group, the key will change once more by itself when the person who runs the group updates.
- **Kot no longer hangs at start.** It could happen if you closed it at the very second another device was joining a chat, or if your second device lost its connection before it got everything from the first one.
- **When a phone or laptop wakes up, Kot finds people right away.** What they wrote to you while it slept arrives within seconds. Before, it could take about ten minutes.
- **Ten photos in a row ring once,** not ten times: on the phone and on the computer.
- **You can copy the QR code of your Kot invite as a picture** on the computer too, and paste it into an email or another messenger.
- **A link preview shows up even if its picture did not load.** Before, when the picture server kept silent, the title was lost too.
- **On the phone there is no longer an empty strip between the message field and the keyboard.**
- **On Android 10, a new to-do list or reminder always shows its title and Back button.** Before, they could disappear.
- **On the phone, a password from “Saved” no longer flashes in a screen recording.** Before, it could end up in a couple of frames when you hid it.

### 0.30.0 — 25 December 2026

- **A New Year look.** From 23 December to 9 January, chats have string lights, snow and a winter background, a different one for each theme. Where no chat is open, on the lock screen and at the first start, a manul in a Santa hat peeks out. On 10 January Kot goes back to normal by itself, and it dresses up again next year.
- **Fireworks at midnight on 31 December,** if Kot is open. Open it later, but before one in the morning, and the fireworks will have waited for you.
- **Your background stays yours.** If you chose another one or your own picture, only the lights and the snow are added.
- **Don't like it? Turn it off:** “Settings” → “Appearance” → “New Year”. The whole look and the snow have separate switches. The choice applies to one device, and you see it only during the holidays.
- **Snow falls only while you are in the Kot window,** and on the phone for the first seconds after you open a chat. It doesn't get in the way of a game or drain the battery.
- **Your own stickers.** Smiley panel → “Stickers” → “Mine”: add a picture from a file, or from the gallery on the phone. A transparent background is kept. The stickers appear on all your devices, and you can have up to 200.
- **You can take a sticker someone sent you:** click it → “Add to my stickers”.
- **If the other person has an older Kot,** they see your sticker as a picture with the caption “🐱 Свой стикер”.
- **Before you delete a message, you can see who will lose it.** “Delete for me” comes first, “Delete for everyone” last, and each has an explanation. The phone does the same.
- **A double click no longer erases your data.** On the lock screen, “Forgot your passcode?” → “Erase data”, the second click answered “Yes, erase forever” at once. It was the same on the phone. Now the last question needs a separate answer, and so do all dangerous buttons.
- **Menus and windows work from the keyboard.** The arrow keys move through a menu, Tab stays inside the open window, and Esc closes only the top one. You can see what is selected, and the cursor then returns to the input field.
- **Newcomers have something to click.** While there are no chats, the window on the computer offers “I have an invite” and “Invite to Kot”.
- **Times, ticks and hints are easier to see** in all four themes and on the phone. Buttons and counters are darker, so the white on them is easier to read.
- **You can turn on “Do not disturb” and lock Kot from the tray:** right-click the manul next to the clock. The mode also shows in the manul's tooltip. It is the same status as the one under your name in the menu: the people you talk to see it, and all your devices share it.
- **“New chat” is next to the search.** The button for a new tab now has a tab icon instead of a plus.
- **In the chat and message menus, what you use often is at the top,** on the phone too. On the computer, calls have moved down. “Notifications…” shows what is selected.
- **The invitation says where to get Kot:** instead of “ask me” it has a link to the download page.
- **On the phone, a gear opens the settings,** at the top right. Your picture on the left now opens your profile.
- **Search on the phone** takes the whole screen: no tabs and no reminders above the results.
- **You can turn the phone on its side.** Android's buttons no longer cover “Send” and “Video call”, and the call screen uses the width. Tap the video to hide the buttons over it, tap again to bring them back.
- **Android's large text** is no longer cut off: rows, headers and the captions under the call buttons grow with it. Reminders at the top scroll together with the chats and don't take their place.
- **An incoming call no longer goes without its screen.** On Android 16, the first call after you changed the wallpaper or theme could ring with the screen dark and no notification. Now it always appears.
- **The ≡ menu fits in a small window too.** Your address there is down to “Copy” and a QR code; the whole of it is now in “Settings” → “Profile”. The reminder about a device that has been silent for long is a single line.
- **GIFs in the panel no longer overlap,** and the last note in “Saved” no longer disappears from the chat list when you add many GIFs in a row.
- **Small things:** a “Change photo” button in the profile, avatar letters are taken only from words, you can go on typing after clearing the search, the smiley panel fits in a low window, in the smallest one the video call buttons no longer touch its edges, on a locked phone the call buttons line up and no longer cut off their labels, and the samples of ready-made backgrounds in the settings show their own pattern.

### 0.29.0 — 24 December 2026

- **The same as 0.28.0:** there is nothing new in it, one release came out under two numbers.

### 0.28.0 — 24 December 2026

- **Calls on the phone.** The handset and camera buttons are at the top of a chat, as on the computer. You can call from phone to phone and between a phone and a computer.
- **An incoming call** always rings: when Kot is minimised and when the phone is locked. You can answer without unlocking it. If Kot has a passcode, the lock screen doesn't show who is calling, and you answer after entering the code.
- **The call goes on when Kot is minimised.** A call bar stands above the chats, and the notification has a “Hang up” button.
- **Sound** goes to the earpiece, the speaker, headphones or Bluetooth. The screen turns off when the phone is at your ear.
- **Video:** the other person fills the screen, you are in the corner, and you can flip the camera. You can see a computer's shared screen on the phone; sharing the phone's own screen isn't possible yet.
- **A group call** starts from “+” → “Group call”, or with the handset in a group. A computer is a better place to hold it: everyone's voice and video goes through whoever holds the call.
- **The microphone and the camera** are allowed in Android separately, at the first call.
- **The window no longer jerks when you resize it.** The frame used to run ahead, and the messages caught up in jumps. Now they move together. This is on Windows; on Linux it works as before.
- **A locked Kot is no longer silent.** While the lock was on the screen, nothing told you about a new message. Now you get a notification, still without the name or the text.

### 0.27.0 — 23 December 2026

- **Kot now speaks English too.** A new Kot takes the language from your system, and one you already use stays in Russian. You can choose the language yourself in “Settings” → “Appearance” → “Language”, and in the same place on the phone. Each device has its own language.
- **The release notes are in two languages as well,** starting with the very first version. Everyone sees them in their own.
- **Kot doesn't translate messages:** you see them exactly as they were written. A person with the other language has the same conversation, and a sticker in the chat list is labelled in their language.
- **The strip on the right while you resize the window is no longer white:** it has the colour of the chat background. It is gone completely in 0.28.0.

### 0.26.1 — 23 December 2026

- **The phone no longer falls asleep with its screen.** Kot used to fall asleep when the screen went off: a message waited on the sender's side until you picked up the phone. Now Kot stays connected as long as there is a network. The battery drains faster; you can turn this off in “Settings” → “Notifications and background” → “Stay connected”.
- **Kot asks for what it needs to receive messages.** If Android cuts it off while the phone is lying idle, or hides its notifications, a bar above the chat list says so and has an “Allow” button. Tap it once.
- **The phone kept quiet about some messages.** If they arrived right after you connected the phone to your Kot, it took them for old ones, and those that arrived while Kot was starting were sometimes treated as already shown. Fixed, on the computer too.
- **The phone no longer goes silent because of the computer.** The “Do not disturb” status is shared by all your devices, and it used to stop the phone from showing notifications at all. Now they arrive without sound.
- **You can see what blocks notifications.** On the phone: “Settings” → “Notifications and background”. It tells you if Kot's notifications are turned off in Android or if you have “Do not disturb” on, and has a button to fix it.
- **Twelve new manul stickers**, more expressive retro smileys and a new Kot icon.
- **The chat menu on the computer** no longer runs off the bottom of the window when an error message appears in it.

### 0.26.0 — 22 December 2026

- **You can call a person by name in a group.** Type `@` and choose someone. Their name will be highlighted in the message on their side, and the group will show “@” in their chat list. `@all` calls everyone, `@here` calls those who are online right now.
- **If you were called while you were away**, a bar saying “You were mentioned here” appears above the conversation, and “Show” takes you to the message.
- **Windows notifications about messages.** They pop up in the corner while you're not looking at Kot; click one to open the chat. You can turn them off in “Settings” → “Sounds and notifications”.
- **A group can have a bot.** It brings messages from other services: a build failed, an issue was opened. You can tell it by its “About” line: “A bot. Brings messages from other services and sees the whole group conversation”. It is not part of the installer: whoever needs it sets it up on a separate machine.
- **Mute a chat.** Right-click a chat → “Notifications…”, or press and hold on the phone: everything, only when you're called, or nothing. The choice works on all your devices, and calls always ring.
- **Links can be clicked and show what's behind them.** Paste a link and a preview appears above the input field: the page's title and picture. The other person sees a card below the message. On both the computer and the phone.
- **Only you load the preview.** The other person doesn't visit the site until they click the link themselves. If you don't want a preview, click ✕ above the input field or turn previews off altogether: “Settings” → “Appearance” → “Links”.
- **Click a sticker to open its whole set.** You can send one straight from there.
- **The smiley panel has three sections: “Emoji”, “Stickers” and “GIFs”.** The panel opens where you left it.
- **Your own GIFs.** If you like a GIF in a conversation, right-click it → “Add to GIFs”, or press and hold on the phone. Or use “From file” in the panel, “From gallery” on the phone. Clicking a GIF in the panel sends it right away. Your GIFs are the same on all your devices, up to 200 of them.
- **To remove a GIF**, click ✕ on it, or press and hold on the phone. Kot asks in a separate window. Wherever you have already sent it, it stays.
- **Kot on the phone updates itself.** A new version arrives over the same network as on the computer. On Wi-Fi it downloads by itself; on mobile data Kot tells you how many megabytes it is and waits. Only what has changed is downloaded.
- **It installs when you tap “Update”.** The first time, Android asks you to let Kot install apps. Kot closes for a few seconds, and then a notification calls you back. Your messages stay.
- **“Settings” → “Updates” on the phone:** which version is installed, what's happening with the new one, “Skip” and “Check now”.
- **Kot finds people faster when the connection is weak.** If the first attempt failed, it used to try again after about ten minutes. Now it looks for a new chat or a new device of yours every 15 seconds for the first five minutes, and for other chats several times in the first minutes after starting or after a change of network. On both the phone and the computer.

Good to know. When you type a link, Kot opens the page straight away, before you send the message, and the site sees your network address. If a link works only once, for example for signing in or resetting a password, it may be used up at this point: turn previews off for those. A person with an older version sees “🔗” before the text instead of a card.

You can only pick from your own GIFs: there is no internet search, so that no service sees what you're looking for. The other person receives an ordinary picture, even with an older version. GIFs are stored in “Saved” but are not shown in its feed. If another device of yours has a Kot older than 0.26.0, they will show up there in “Saved” as pictures captioned “🎬 Гифка из ваших гифок”.

The first time, Kot is installed on the phone from a file; it works on Android 10 and newer. On a phone with Google services, a Play Protect window recommending an app scan may appear: Google doesn't know Kot. The scan button sends the app's file there; it contains none of your messages. To install without sending it, tap “More details” → “Install without scanning”.

### 0.25.0 — 21 December 2026

- **“Invite to Kot” in the ≡ menu.** One invite for everyone: click “Copy message” and send it to anyone you like, even to many people at once. The new person installs Kot, chooses “Join with an invite” and pastes your whole message. There is no need to exchange addresses any more.
- **No chat starts without your consent.** “Vera wants to write to you” appears above the chat list, with “Accept” and “Decline” buttons. The guest isn't told about a refusal.
- **You can turn the invite off** in the same place where you created it. Nobody else will be able to ask with it, and chats with those you accepted will stay.
- **On your side** you can see whose answer you're waiting for and withdraw your request.
- The invite and the requests are visible on all your devices, and you can accept on any of them.
- **The passcode is checked by itself** as soon as it is typed in full: there is no need to click “Unlock”. If you set your passcode earlier, you'll have to click it once after the update, so that Kot learns how many characters it has.
- **Your own tabs.** If you choose nothing, a tab is created empty instead of with all chats. A chat can be removed straight from a tab: right-click it → “Remove from tab”. If it is the chat's last tab, Kot tells you so. Deleting a tab is now confirmed in a separate window.
- **The number of unread messages is now also on Kot's button on the Windows taskbar**, not only on the icon next to the clock. With “Do not disturb” it is still there, but grey and without sound. If Kot was closed with the close button, it has no taskbar button, and the number is on the manul next to the clock.

Good to know. Nobody can read your messages with the invite. But whoever receives it knows your Kot address and, while you're online, can also find out your network address. A guest chooses their own name: if in doubt, compare the address. Kot 0.25.0 and newer understands the invite; an older one says it was created by a different version.

### 0.24.2 — 21 December 2026

- **Kot has been tested for strength.** Before inviting people, Kot was examined the way an attacker with their own modified copy of the program would do it, and everything found was fixed. A stranger who knew only your address couldn't read your messages before either: the problems were dangerous from people you already write to or have been in a group with.
- **A damaged record no longer closes Kot.** Someone with a modified program could make Kot on a computer close and not start again. Now such a record is simply not read.
- **Nobody can take another person's name.** A chat started by one person can't be passed off as a chat with another, and a foreign chat can't be mixed into a real one.
- **Groups are more reliable.** Someone who used to run the group or help with it can no longer add their own person, take the group back or rename it.
- **A stolen device.** If a thief managed to connect a new device through the revoked one, it won't read anything new, and the other person won't move to its chat.
- **Strangers can't find out who writes to whom.** Kot says nothing about your chats to anyone who hasn't proved they are in them.
- **Files.** “Open” opens only documents, pictures, sound, video and archives; everything else is shown in its folder. A saved file is marked as coming from the internet, so Windows asks before running it.
- **Picture bombs.** Kot doesn't show a small file that claims to be a huge picture. A picture larger than 4096 × 4096 pixels can't be sent, Kot asks you to make it smaller; ordinary photos are smaller, and Kot's window also shrinks them by itself.
- **Phone.** With a passcode on, the list of recent apps shows an empty card for Kot instead of the last open chat (Android 13 and newer).

Good to know. Please update: only the new Kot is protected, and it talks to 0.24.1 as usual. If you erase Kot's data, the files you opened or saved from chats stay in “Downloads”, in the Kot folder: delete them yourself.

### 0.24.1 — 19 December 2026

- **You can delete a group you have left.** The “Delete the group…” button is above the input field, in the right-click chat menu and in the group's details. The group disappears from the list on all your devices together with its messages, pictures and files, and the disk space is freed. The same goes for a group you were removed from.

Good to know. Nothing changes for the other members. If someone hasn't yet downloaded a file of yours from this group and nobody else has it, it can no longer be downloaded. Your second device will delete the group once it updates to 0.24.1; until then it will show “you left this group”. If you are invited again, the group comes back.

### 0.24.0 — 18 December 2026

- **Kot for Linux.** For Ubuntu, Linux Mint and Debian there is a `.deb` installer. It's the same Kot inside: chats, groups, files, calls, screen sharing. A Linux computer can also be connected as a second device to an identity you already have on Windows.
- **It updates the same way.** The administrator password is needed once, during installation. After that new versions arrive over the network, with the same “Restart” bar.
- **The passcode on Linux.** Normally the key to your identity is kept by the GNOME or KDE keyring. If the system has none, Kot asks you to create a passcode on first start and then asks for it every time.
- **“Later” now means a day.** After “Later”, the “A new version is ready” bar used to hide for a week; now it comes back tomorrow. As before, Kot updates itself at the next start.
- **“System default”.** This is the new name of the “As in Windows” theme.

Good to know. On Linux the close button hides Kot next to the clock only if the desktop shows icons there. Ubuntu and Mint do, Debian with GNOME doesn't: there the close button closes Kot completely, and messages arrive when you open it.

### 0.23.1 — 18 December 2026

- **A fresh Electron, the first over the network.** 45.8.2 instead of 45.6.1. Electron is the program Kot runs in, and the new one contains the latest fixes of the Chromium browser. The buttons and windows are the same.
- **If you have 0.23.0.** Everything arrives by itself: about 130 MB in the background, then the usual “Restart” bar. The window closes and opens again in a few seconds.
- **If you have an older version.** The bar appears twice: first with the new version of Kot, then with the new Electron. Click “Restart” both times.
- **Fixed.** If Kot locked itself because nobody was at the computer and you entered your passcode right away, it opened and locked again a couple of seconds later. Now it stays open.

Good to know. `Kot.exe` changes for the first time since installation, so your antivirus may check it again, and the firewall may ask about Kot once more. Choose “Allow”.

### 0.23.0 — 18 December 2026

- **Electron updates itself.** Electron is the program Kot runs in: it handles the window, sound and video, and it often gets security fixes. To change it, you used to have to download the installer and install Kot again. Now a new Electron arrives over the network, like the rest of Kot.
- **How much is left.** Electron is large, about 130 MB, and downloads in the background. “Settings” → “Updates” shows how much has been downloaded. When everything is ready, the usual bar with a “Restart” button appears.
- **If it doesn't work.** A new Electron is first checked separately and only then put in place. If Kot still doesn't open in it, the previous one comes back by itself in a few seconds. Your messages and identity are not affected.
- **A spare release key.** Kot's updates are signed with a key that only the person releasing them has. If that key is stolen, it can now be replaced: Kot will stop trusting the old one and won't install updates from the thief.

Good to know. Electron itself is unchanged in this version: 0.23.0 only teaches Kot to replace it. The first new one arrives with the next version, 0.23.1.

### 0.22.0 — 18 December 2026

- **Read receipts.** The ✓✓ ticks on your message change colour once it has been read. The exact time is in the tooltip on the ticks and in the message menu. In a group the colour changes as soon as at least one person has read it.
- **Who has read it in a group.** Right-click your message → “Read by 3” for a list of who and when. Only the author of the message sees it.
- **A switch.** ≡ menu → “Settings” → “Profile” → “Read receipts”. If you turn it off, people won't know whether you have read their messages, but you won't see who has read yours either. It works on all your devices.
- **Copy and save a picture.** Click a picture to open it: “Copy” and “Save as…” are at the top right, and also on right-click. The same is in the menu of a message with a picture. The picture is saved exactly as it arrived, and an animation stays an animation.
- **Helpers in a group.** The person who runs the group clicks a member → “Make a helper”. A helper invites people, removes members and changes the name, even when the person who runs the group is offline. Only the person who runs the group appoints, dismisses and removes helpers and hands the group over. They can't be removed themselves.
- **If the person who runs the group disappears.** After they have been offline for 30 days, a helper gets a “Take over the group” button in the group's details. When they return, they become a helper.
- **When the person who runs the group leaves.** The group goes to a helper, even one who is offline right now. If there are no helpers, it works as before: it goes to a member who is online.
- **Fixed.** If someone was removed from a group and invited again while they were offline, the invite got lost. Now it arrives. Also, someone who had once left a group, come back and then been removed saw “You left”; now it says “You were removed”.

Good to know. There is no server, so Kot learns that a message was read when you are both online. A person with an old version doesn't report reading. **In a group that has a helper, everyone needs Kot 0.22.0:** whoever hasn't updated won't see new messages and can't write. Kot will ask them to update, and after that everything arrives. When you appoint a helper, Kot tells you who still has an old version. Groups without helpers keep working with old versions.

### 0.21.0 — 18 December 2026

- **“Saved”.** At the top of the chat list there is a chat with yourself. Only your devices see it, and it is the same on all of them. Write notes there, and add pictures, files and voice messages as in any chat.
- **“Save to “Saved””.** Right-click any message → “Save to “Saved””. The text, picture, file or voice message goes there with a note of who it is from and which group.
- **A to-do list.** The “+” button to the left of the input field. Click an item to tick it off. You can paste several lines at once, and each becomes an item. What you tick on one device is ticked on the others.
- **A reminder.** Once, or every day, week, month or year. When it's due, a Windows notification appears on all your devices where Kot is running, and a bar appears at the top of the window. “Done” on one device clears it everywhere. You can snooze it for 10 minutes, for an hour or until tomorrow morning. If Kot was off, it reminds you when it starts.
- **A password.** The title, login and website are visible straight away; the password and its note open with Kot's passcode. You are asked for it once every 5 minutes. “Copy” puts the password on the clipboard and wipes it from there after 30 seconds. Passwords don't appear in search or in the chat list. If Kot has no passcode, it asks you to create one first.

Good to know: reminders appear only while Kot is running (hidden in the tray counts) and has been opened with the passcode after starting. Update all your devices: an older version shows “Saved” as an ordinary group with text instead of cards, and the passwords themselves are not in that text. Don't invite anyone to this group from an older version.

### 0.20.6 — 18 December 2026

- **Your own tabs.** “+” to the right of the tabs creates a new one: a name, chats you tick by hand, and the options “All personal chats”, “All groups” and “Unread only”. For example, “Work” with three chats and two groups, or “Unread” with every chat that has something new: a chat disappears from it once everything has been read (it stays while it is open).
- **On all your devices.** Create a tab on the computer and it appears on the laptop too. Other people don't see it.
- **The tab menu on right-click.** Edit or delete your own tab (Kot asks first; the chats stay), or hide a built-in one, “Personal” or “Groups”. “All” always comes first and can't be hidden.
- **Rearranging.** Drag a tab to another place with the mouse. Or use “Manage tabs…”: all tabs in order, arrows to move them up and down, and switches for “Personal” and “Groups”, which is how you bring a hidden tab back.
- **“Add to tab…” in the chat menu.** Right-click a chat → “Add to tab…” to tick which of your tabs it should be in.

### 0.20.5 — 18 December 2026

- **Larger reactions.** The reaction cats have been redrawn: a rounder head filling the whole square, a thick outline, and large eyes, thumb, heart and tears. Below a message they are now 32 pixels instead of 24, and 32 in the message menu too. People with poor eyesight can see them as well. A person with an old version keeps the old cats: a reaction travels over the network as a name, not as a picture.
- **A number in the tray.** Instead of a small red dot, the manul in the tray has a red circle with the number of unread messages, “9+” from ten on. The digit is sharp even in the smallest icon.
- **What's new is visible in the chat list.** A chat with unread messages or a group invite has a bolder name, its last message isn't faded, and there is an envelope at the top right of its circle.
- **“Do not disturb”.** The circle in the tray is grey and there is no envelope in the list: you see the number, but nothing shouts at you.

### 0.20.4 — 18 December 2026

- **Round smileys.** The “ICQ style” section has been redrawn: 60 round smileys in the spirit of the old ICQ and QIP, with a yellow head, a soft outline, big eyes and little hands. Almost all of them move: they blink, laugh, cry rivers, bang their heads against the wall, roll on the floor, wave and dance.
- **The previous 33 have a new look.** The codes are the same, so “:)”, “*WALL*” and others you have already sent show up as the new smileys straight away.
- **27 new ones.** A big grin, losing my mind, knocked out, studying, a ninja, a pirate, ribbons, being sick, a New Year deer, shouting, listening to music, thinking, pretty please, an idea, a party, hooray, the signs SOS, BANNED and ТОРМОЗ, a hammer blow, a letter, coffee, hungry, a cake with a candle, plucking a daisy, a heart, a gravestone. Type the new ones as a word between asterisks, such as “*YAHOO*”, “*NINJA*” or “*ТОРМОЗ*”; the heart is “<3”. Old versions of Kot show this text.

### 0.20.3 — 18 December 2026

- **Search in the open chat.** The magnifier in the chat header or Ctrl+F opens a search bar above the messages. Kot goes straight to the newest match and says which one it is: “1 of 12”.
- **From match to match.** Enter or ↑ goes to an earlier one, Shift+Enter or ↓ to a later one; the arrows next to the count do the same. If a match is far up, the messages load by themselves.
- **Matches are highlighted.** The words you searched for are marked in every matching message on the screen, more brightly in the one you jumped to. File names are searched too.
- **How it searches.** Just like the search on the left: all the words, letter case doesn't matter, from two letters. While the bar is open, new messages containing the words are added to the count without the feed jumping to them. Esc closes the search.

### 0.20.2 — 18 December 2026

- **Tabs above the chat list: “All”, “Personal” and “Groups”.** A tab has a number: how many of its chats have unread messages or an invite. Kot remembers which tab was open. While you're searching there are no tabs: the search covers all chats.
- **A right-click chat menu.** In the chat list: call, video call (groups are voice only, video is turned on during the call), details, “Mark as read” if something is unread, and for a group also “Leave the group…”, with the same question as in its details.
- **Pin to top.** Pinned chats stand above the others, the last one pinned comes first, and each has a pin. New messages elsewhere don't overtake them. Pins are the same on all your devices; the people you write to don't see them.

### 0.20.1 — 18 December 2026

- **A smiley right in the input field.** Type “:)” and it becomes a picture at once, as in the old ICQ. Smileys from the panel also appear as pictures. The message is still sent as text, so old versions of Kot show “:)”.
- **Changed your mind? Ctrl+Z.** The first press turns it back into “:)” as plain text, and it stays that way.
- **“ICQ style” in pixels.** Instead of 24 round ones there are 33 pixel smileys in the spirit of the old ICQ, many of them animated: banging its head against the wall (*WALL*), rolling on the floor (*ROFL*), clapping (*CLAP*), dancing (*DANCE*), facepalm (*FACEPALM*), scratching its head (*SCRATCH*), waving (*HI*), nodding (*YES*), shaking its head (*NO*). The codes are in the tooltips.
- **Click your avatar in settings.** In “Settings” → “Profile” you now change your avatar by clicking the circle itself, as in the ≡ menu. The separate button for choosing a picture is gone.

### 0.20.0 — 18 December 2026

- **3D emoji.** In messages, quotes and the chat list, emoji from the panel are now three-dimensional: Microsoft's Fluent Emoji 3D instead of the flat Windows drawings. A person with an old version sees the same emoji as drawn by Windows: in the message they are ordinary characters.
- **ICQ style.** A new section of the panel with 24 round yellow smileys. They are sent as text: “:)”, “;)”, “:D”, “8-)”, “*DRINK*”. You can also type such a code by hand, and Kot draws the smiley. There will be no smileys in “http://” or “10:30”: a code is recognised only when it stands on its own.
- **Text is what gets copied.** If you select and copy a message with smileys, you get the same characters and codes.

### 0.19.0 — 18 December 2026

- **QR codes.** “My address” in the ≡ menu, a chat invite and the lines for connecting your own device now have a “QR code” button next to “Copy”: a large code, black on white in any theme.
- **Scan a QR code.** The fields for the other person's address, for an invite and for connecting a device have “Scan QR code”. The code is read by the camera (the one chosen in settings) or from a picture: paste a screenshot with Ctrl+V, or drag a file into the window or choose it with the button. The line from the code goes into the field.
- **The camera is on only briefly.** It turns on when the scanning window is open and goes off as soon as the code is read or the window is closed.
- **Esc closes the top window.** If one window is open on top of another, Esc closes only the top one.

### 0.18.0 — 17 December 2026

- **Drawings.** The brush next to the paper clip opens a blank white sheet. A brush in three thicknesses, ten colours and your own, an eraser, a fill that colours the whole sheet, undo and redo (Ctrl+Z, Ctrl+Y) and “Clear”.
- **Draw on it.** A picture attached before sending, and any picture in a conversation, yours or not, has “Draw on it”: circle something, point an arrow, add a moustache. The eraser removes only what you drew and doesn't touch the picture itself.
- **How it is sent.** “Done” puts the drawing above the input field like a chosen picture, and you can add a caption. The other person gets an ordinary picture, which versions before 0.18.0 show too.
- **Nothing gets lost.** If you have drawn something, the close button, Esc and a click outside the window first ask “Discard the drawing?”.
- **Deleting with a short menu.** “Delete” in the message menu no longer opens a large window: three lines appear in place of the menu, for everyone, for the other person and for you.
- **Avatar and status from the menu.** Click your circle in the slide-out menu to choose a new avatar. The “● Online ▾” line below your name changes your status with one click.

### 0.17.0 — 17 December 2026

- **Files.** Send any file up to 2 GB, with a caption: use the paper clip, paste it from the clipboard or drag it from File Explorer onto the chat. In the conversation a file has an icon, a name and a size.
- **Receiving.** A file up to 20 MB arrives by itself. A larger one arrives when you click “Download”: a ring runs around the icon and you can see how much has come; “Stop” interrupts the download, and “Download” carries on from the same place. The file arrives while its sender or someone who has already downloaded it is online: everyone who has it shares it.
- **What you can do with a file.** “Open” puts the file in “Downloads\Kot” and opens it in its own program. “Show in folder”. “Save as…” puts it wherever you say. Kot never runs programs itself (`.exe`, `.bat`, `.msi` and the like): it only shows them in their folder.
- **Voice messages.** While the input field is empty, there is a microphone in place of “Send”. Click it to start recording: you see the time and the volume; “Send” sends it, “Cancel” or Esc throws it away. Up to 15 minutes, after which it is sent by itself. It records from the microphone chosen in settings.
- **Listening.** A button, a volume strip (click it to jump to that place) and a speed of 1×, 1.5× or 2×. Starting another voice message stops the previous one.
- **A picture over 8 MB** (a large GIF, for example) is now sent as a file instead of being refused.
- **A file's caption** can be edited and removed like a picture's caption.
- **Busya looks like herself.** All her stickers have been redrawn: she sits like a pear (small head, large behind), her tail has dark stripes, her front paws are wide apart like a bulldog's, and she usually frowns. “Busya approves” is now a sideways thumbs up.
- **Fourteen more stickers with Busya, which makes forty-six:** with a mop, zoning out, frowning, displeased, Busya the bulldog, refusing to be picked up, lounging around, clinging with her claws, giving a like with her little toe, having her belly scratched, scared of the mirror, waiting in the mirror for someone to get up, waking you with a meow and waking you with a claw. A person with a version before 0.17.0 sees the new stickers as words.
- **Updates in settings.** “Settings” → “Updates”: which version is running, whether there is a new one, “Check now”. These notes are there too: the latest version is open, and earlier ones are folded away below.
- **“Skip” for a new version.** The “A new version is ready” bar now has three buttons. “Restart” works as before. “Later” brings the bar back in a week if Kot keeps running all that time; at the next start the new version is installed by itself, as before. “Skip” means this version won't be installed and Kot won't mention it again; the next one arrives as usual. If you change your mind: “Settings” → “Updates” → “Install anyway”.
- A person with a version before 0.17.0 sees the line “📎 name · size” with the caption instead of a file, and “🎤 Голосовое сообщение · 0:12” instead of a voice message. They can't open the file or the recording until they update.

### 0.16.0 — 17 December 2026

- **Profile.** “Settings” → “Profile”: your avatar, name, a line about yourself of up to 70 characters, status and last seen time. The people you write to and the members of your groups see all of this, and your profile is the same on all your devices.
- **Avatar.** Move a picture from your computer with the mouse and zoom with the slider or the wheel: what's in the circle becomes your avatar. GIFs and animated WebP up to 2 MB stay animated. Your avatar is visible in the chat list, in the header, next to messages in a group and in the list of members.
- **Status.** “Online”, “Away”, “Busy” and “Do not disturb”: a coloured dot on your circle while you are connected. “Do not disturb” also turns off the message sound for you; calls ring as usual.
- **Is the other person online?** Below the name in the chat header: “online” or their status, and if they aren't there, when they were last seen: today at 14:05, yesterday, or on 12 December. The time is when your Kot and theirs were last connected: there is no server, and your Kot doesn't know where they were without you.
- **You can hide your own time.** Then people only see “recently”, “this week” or “this month”, and you see the same about them.
- **The other person's profile.** Click the chat header for a large avatar, “About” and whether they're online. For a group member, click their line in the group's details.
- **Several reactions.** You can put several cats on one message at once: a new reaction no longer replaces the previous one. Clicking your own removes only that one.
- **The person who runs a group can leave it too.** There used to be a hint, “hand the group over first”, and no button. Now there is a button, and the window tells you straight away who will run the group next: a member who is online now. If nobody is online, Kot waits for the first one to appear, hands the group to them and then leaves; while it waits, you can cancel. You can still hand the group to a particular person as before: click the member, then “Hand over the group”.
- **A short conversation sits at the bottom,** next to the input field, as in other messengers. It used to sit at the top with empty space below it.
- **The message sound no longer plays for nothing.** It could play when Kot started or again for a message that had already arrived, and you'd look for a new message in vain.
- **Stickers: the cats' hind legs are visible.** They were barely visible, and it looked as if the cat had four front legs. Now you see the thighs and feet at the bottom sides, the front legs only in the middle, and the tail raised. 35 stickers have been redrawn.
- A person with a version before 0.16.0 doesn't see your profile, and you don't see theirs; of your reactions to one message they see the last. Messages and calls work as before.

### 0.15.0 — 17 December 2026

- **A settings window.** Menu → “Settings”, with sections on the left: your name, “My devices”, “Passcode”, “Appearance”, “Camera and microphone”, “Sounds”. The menu items for your name, devices and passcode have moved here. “Theme” is also still in the menu for quick switching.
- **Chat background.** In “Appearance”: “Match theme”, “Sea”, “Sunset”, “Lavender”, “Mint”, “Night”, “Paws”, “No pattern” or your own picture from the computer. All chats share one background.
- **A sound for new messages.** It plays when the chat isn't in front of you: the window is minimised or in the tray, you are in another program, or another chat is open. It is on from the start; turn it off or choose another in “Sounds”. One of the sounds is “Meow”.
- **Ringtones.** Separate ones for a call, for a video call and for the tone while you wait for an answer; each sound has its own volume and a “Play” button.
- **Camera and microphone.** Choose which ones to start a call with and check them beforehand: a picture from the camera and a volume bar for the microphone.

### 0.14.3 — 17 December 2026

- **The input field grows with the text.** When empty it is one line high; a long message or pasted text stretches it up to ten lines, after which the text scrolls inside the field. The latest messages don't disappear behind it.

### 0.14.2 — 17 December 2026

- **The manul in small icons no longer looks like an owl:** a wide flat head, ears at the sides, half-closed grumpy eyes, spots on the forehead and stripes on the cheeks. This is the icon in the tray, in the window's title bar and on the taskbar.
- **An icon without the blue background:** just the manul's head, in all sizes.
- **Shortcuts get the manul after an update over the network too.** The shortcut in the Start menu and on the desktop, and with it the taskbar button, used to keep the cloud until a new installer. Now Kot sets their icon itself when it starts. If the taskbar button still has the cloud, close Kot completely (right-click the manul in the tray → “Quit”) and start it again.

### 0.14.1 — 17 December 2026

- **Sixteen more stickers with Busya**, based on new photos, which makes thirty-two. Busya is shy, peeks, listens, can't sleep at night, sits under a blanket, by the Christmas tree, in a box and in the washing machine, shows her toe beans and her tongue, sneaks, dreams, is in bliss, sulks and is suspicious; there is also a baby Busya. A person with 0.14.0 sees the new stickers as words until they update.

### 0.14.0 — 17 December 2026

- **Themes.** Menu → “Theme”: as in Windows, “Light”, “Dark”, “Manul” (light, sandy, with yellow) and “Busya” (dark, blue-grey, with amber). The theme changes at once.
- **Stickers with Busya**, a British Shorthair cat: sixteen of them, in their own tab next to the manul. Among them are Busya in the sink, belly up, giving a paw, and as a loaf on the scales. A person with a version before 0.14.0 sees words instead of the picture, for example “🐱 Стикер: Буся спит”.
- **Tray.** The close button no longer closes Kot but hides it next to the Windows clock: messages arrive, calls ring, and the window appears by itself when someone calls. Unread messages show as a red dot on the icon. To exit completely, right-click the icon → “Quit”.
- **Kot's icon is a manul:** on the window, on the taskbar and in the tray. The shortcut in the Start menu and on the desktop gets it after you install a fresh installer; with an update over the network the shortcut keeps the old cloud for now.

### 0.13.1 — 17 December 2026

- **You can drag a picture with the mouse** from File Explorer to any place in the open chat: the messages, the header or the input field. While the file is over the chat, a hint covers it. If it isn't a picture or can't be attached right now, for example because you are editing a message, the hint says why.

The first fix after live testing.

### 0.13.0 — 17 December 2026

- **Search through messages.** From two letters on, the “Search” field above the chat list also searches the messages of all chats. Matches are listed below the chats, newest first: the chat, the time, who wrote it and an excerpt with the word highlighted.
  - Letter case doesn't matter. If there are several words, all of them are needed.
  - A click opens the chat at that message and highlights it.

### 0.12.0 — 16 December 2026

Right-clicking a message, or the button next to it, opens a menu:
- **Reaction**: six cats. Each person has one reaction per message, and clicking your own removes it.
- **Reply**: the answer is sent with a quote. Clicking the quote scrolls to the original message.
- **Edit**: your own message, or a picture's caption. An edited message is marked “edited”. The up arrow in an empty field takes your last message for editing.
- **Copy text.**
- **Delete** your own message for yourself, for the other person (in a group, for the members) or for everyone. Someone else's only for yourself.

A person with a version older than 0.12 sees lines in the conversation instead, in Russian: a reaction, a corrected text, a deleted message. What you deleted stays on their side: without a server someone else's copy can't be erased.

### 0.11.0 — 16 December 2026

- **Video in group calls.** The current speaker is large, circles with all participants are below the video, and your own picture is in the corner.
- **Screen sharing in a group call** appears large for everyone, with the name of the person sharing.

### 0.10.0 — 16 December 2026

- **Screen sharing** in a one-to-one call: the whole monitor or one window, with the monitor button on the call bar.
  - The screen takes the place of the camera.
  - The computer's sound is not transmitted, your voice comes from the microphone.
  - The other person can open the shared screen across their whole monitor to read small text.

### 0.9.0 — 15 December 2026

- **Calling from a group**, with the phone button in the group's header. Any member can call.
  - The others see a “Call in progress” bar with a “Join” button, even if they come online later.
  - The person who started the call can leave: it passes to another member.

### 0.8.1 — 15 December 2026

- Windows Firewall now asks only about Kot: the separate program `bare.exe` is gone. The app has become smaller.

### 0.8.0 — 15 December 2026

- **Group chats with up to 30 people.** Menu → “New group”.
  - A person you invite decides for themselves: “Join” or “Decline”. A newcomer sees all earlier messages.
  - One person runs the group: they invite, remove, rename, and can hand the group over to someone else.
  - Whoever has left or been removed can't read new messages: the group's key changes.

### 0.7.0 — 15 December 2026

- **Group calls with up to 10 people.** Menu → “Group call”, then tick people from your chats. From an ordinary call, use the button with a person and a plus. The participants don't have to know each other.

### 0.6.0 — 14 December 2026

- **One-to-one video calls.** The camera button next to the phone. You can turn the camera on and off in the middle of a call, and it never turns on by itself. Choose the camera and microphone with the sliders button.

### 0.5.0 — 14 December 2026

- **You can change a chat's key**: the ⓘ button → “Change key”. This is needed if a stranger saw the invite. When you revoke one of your devices, the chat keys change by themselves.

### 0.4.0 — 14 December 2026

- When a device is revoked, the key of your personal database, which holds your chats and devices, changes. The revoked device won't learn about new chats.

### 0.3.0 — 14 December 2026

- **Stickers with the manul**, sixteen of them: the last tab of the smiley panel. A click sends a sticker right away.

### 0.2.0 — 14 December 2026

- **Updates over the network.** A new version arrives over the same network as your messages, without a server, and is signed with the release key. Kot downloads only the files that changed and shows an “A new version is ready” bar. If the new version doesn't start, Kot goes back to the previous one by itself.

### 0.1.0 — 13 December 2026

The first version that was given out:
- one-to-one chat;
- several devices of your own with one identity;
- pictures and emoji, including a separate section with cats;
- names, and your own names for other people;
- voice calls with a choice of microphone;
- a passcode and encryption of messages on disk;
- dark mode.

## What's next

What is in progress, what may come later and what Kot will not do: see the [roadmap](roadmap.en.md).
