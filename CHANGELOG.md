# Changelog

## [Unreleased]

## [1.8.20] - 2027-01-01
### Changed
- Admin, Pemain: "Ganti username" is readable (it was cream on cream). Each player shows the username over the Google name, with the rename link and Dikabari badge below; emails stay on one line (full address on hover) and dates no longer wrap, so the table is easier to scan.
- Admin on phones: a slimmer title bar, and the four tabs fit the screen ("Riwayat" instead of "Riwayat perubahan") instead of the last one being cut off.
- Admin, Ringkasan: stat cards are grouped under Pemain and Match and fill whole rows.
- Admin, Pengaturan: the checkboxes have a bigger tap area, and the number fields are narrower.

## [1.8.19] - 2027-01-01
### Added
- New players see one short hint at the table, such as "Pilih tile → Buang", for their first few turns and claims. × or Pengaturan turns it off.
- A "?" button at the table opens "Cara main": the basic moves, this table's Kim and minimum Tay, and the full Tay list.
- Tap a Tay name on the Hu result to read what it means.
- The lobby shows "Duduk 2/4", and a disabled Mulai says why.
### Changed
- An invite opened without an account shows only the Google button and the room it leads to. The seat follows by itself after login.
- A wrong room code stays in the field, with the reason under it. A refused join shows the reason and a way back to the menu.
- Buat room shows the main choices first. The rest are folded under "Aturan lain", with their current values visible.
- The account panel is one compact row in the lobby and on the join screens; the front menu keeps the full panel.
- Tay, koin and the match winner pop in briefly on the result and standings. Phones set to reduce motion get no animation.
- The koin total line shows only when a match doesn't add up to zero.
### Fixed
- When a login runs out inside a room, the sign-in button appears and the same seat comes back after login.
- When the server limits connections, the game waits longer between tries instead of retrying every few seconds.
- A match start charges exactly one account, even if the server hiccups or the host changes at that moment. A match that never starts gives the match back, bonus included.
- One account can hold only one seat, even when two devices join different rooms at the same moment. A broken room no longer locks its players out of other rooms.
- A match start interrupted by a database outage continues by itself.

## [1.8.18] - 2027-01-01
### Added
- An invite link pasted in WhatsApp now shows a preview picture, title and description.
- "Memuat…" shows while the game is still loading, instead of a black screen.
### Fixed
- A wrong or expired invite link now says the room can't be found, instead of "Menyambung ulang…" forever.
- After a phone sleeps, a dead connection is noticed within about 5 seconds and reconnects by itself, so taps are no longer lost.
- While a claim window is open, nothing sent to the other players depends on whether someone (a player or a bot) can claim or has already answered.
- A room without bots goes back to the lobby when a player leaves during the seat dice, and the host is not charged a match.
- If the host's connection dies without closing, another player becomes host.
- A returning spectator no longer loses a seat in another room or gets past the limit of 8 spectators.
- "Lanjut" from an earlier hand can't skip the next result screen.
- Deleting an account also removes its daily share records and username change entries.
### Changed
- The room server does about half the work per move, with limits against connection flooding and rapid seat or settings changes.
- Browser security headers on maciokyu.com. Smaller logos, and the admin page loads separately. Deploy secrets reach only the deploy steps in CI.

## [1.8.17] - 2026-12-06
### Added
- "Giliran kamu": when it is your turn, your wind label on the felt turns yellow and says "Giliran kamu", the other seats dim a little, and your seat name and the Buang/Tarik button pulse once. When you can claim a discard, the table dims the same way and your claim buttons pulse. Other players never see your cue. Phones set to reduce motion get no pulse.
- A tab left open after a new version is deployed now shows "Versi baru maciokYU! udah ada." with **Muat ulang**; your room seat survives the reload. Closing it hides it until the next version.
### Changed
- The top icons (riwayat, suara, pengaturan) have bigger tap areas: 40px wide everywhere, 40px tall on menus and 32px on the table, where the header keeps its height.

## [1.8.16] - 2026-12-01
### Fixed
- The "Tambah jatah main" title (opened with the green + next to the energy bar) is readable again: it showed as faint cream text on the white dialog because the menu card's heading style leaked into it.

## [1.8.15] - 2026-11-26
### Fixed
- A long admin announcement no longer breaks the front menu: it wraps inside the screen instead of running off one side, so the menu card stays centred and the page no longer pans sideways (seen on iPad Safari).

## [1.8.14] - 2026-11-25
### Added
- The front menu shows a host "energy bar" for signed-in players: today's matches as pips (for example 2/3), banked matches from invites, and the countdown to the 00.00 WIB refill. Premium shows "Tanpa batas".
- A green + next to the bar opens "Tambah jatah main": how hosting uses matches (joining a friend's room is free), +1 match a day for sharing on WhatsApp, +3 banked matches per new friend (up to 10, with your count), Premium coming soon, and the "Bagikan ke WA" button.

## [1.8.13] - 2026-11-25
### Changed
- "Bagikan ke WA" is now a solid WhatsApp-green button with a share icon, so it stands out in the account panel and on the daily-limit notice.
- "Hapus akun" moved from the account panel to Pengaturan (gear icon), in a new Akun section, so it is not tapped by accident. The Hapus Akun help page lists the new steps.

## [1.8.12] - 2026-11-25
### Changed
- Premium accounts (admins included) now see the "Bagikan ke WA" button and a short invite line in the account panel. They still get no extra matches, since their hosting is already unlimited.

## [1.8.11] - 2026-11-25
### Changed
- The feedback address in Settings, at the end of a match and on the Privacy, Terms and Delete-account pages is now maciokyu@gmail.com.

## [1.8.10] - 2026-11-25
### Fixed
- "Kamu masih duduk di room…" and "Kamu masih punya room…" now open as a proper dialog with readable buttons and one line explaining what happens to your old seat, instead of grey buttons with unreadable text above the form.

## [1.8.9] - 2026-11-25
### Added
- "Bagikan ke WA" shares your personal maciokyu.com link on WhatsApp. The first share each day (WIB) adds one extra hosted match for that day. Each new friend who signs in through your link adds three banked matches that don't expire (up to ten friends). The account panel shows today's remaining matches and the banked ones separately, and admins see each player's banked matches and referral count.
### Fixed
- On tablets up to 900px wide the admin Pengguna list shows cards instead of a table that scrolled sideways, and the "Kabari lewat email" checkbox is easier to tap.

## [1.8.8] - 2026-11-25
### Fixed
- With "Susun otomatis" OFF, tapping a tile in your hand selects and discards it again; only an actual drag moves it.

## [1.8.7] - 2026-11-25
### Added
- Each signed-in account picks a unique username once ("Pilih nama"). That name is what everyone sees in rooms, chat and the public table list; two accounts can no longer both play as "Tomok". Only an admin can change it, from Pengguna, with an audit log entry.

## [1.8.6] - 2026-11-24
### Added
- Premium players get a gold "Premium" label beside their name in the room lobby, the public table list and the final standings, and a gold star beside their name at the table. Everyone at the table can see it.

## [1.8.5] - 2026-11-24
### Added
- Meja publik: a new first card on the main menu lists public tables that still have a free seat (host, seats taken, Kim, Min Tay, turn time, bots), refreshed every 10 seconds, with Gabung to join. Buat room has a new choice, "Lewat kode/link" or "Meja publik", which the host can change in the lobby. A table leaves the list once it starts, fills up or closes.
- Before a match the host can remove a player or spectator with "Keluarkan"; that person can't come back to the room until it closes.

## [1.8.4] - 2026-11-24
### Changed
- The host has to sit at the table to start a match or press Main lagi, so one account's daily allowance covers only a table its owner plays at.

## [1.8.3] - 2026-11-23
### Changed
- Behind the scenes: the room server writes the "your room" list to the database only when someone sits, stands or leaves (plus a refresh every 10 minutes), not on every move. That cuts daily database writes by about 90% and keeps the free plan far from its limit.
### Added
- Operations: a daily check of Cloudflare free-plan usage that emails the owner when anything passes 70%, and server logs and traces in the Cloudflare dashboard.

## [1.8.2] - 2026-11-22
### Fixed
- The table fits every screen we checked: 21 sizes from a 360px phone to a 1920px desktop, including phones held sideways and the Xiaomi tablet range. On a phone held sideways the discards stay inside their frame and "SISA" is no longer covered. Melds and flowers no longer touch a player's name or hand, and "Waktu hampir abis" no longer covers the claim buttons. Claim buttons stay on one line, names and badges are at least 10px, and the header buttons are easier to tap.
- On a phone held sideways, chat and Opsi take turns: opening one closes the other, and the CHAT tab is always reachable. Turning the phone back restores what was open.
- Typing in chat on a phone no longer flips the table into the landscape layout when the keyboard opens.
- The Gabung room form no longer scrolls sideways on a 360px phone.
- On a short laptop or tablet screen (up to 690px tall), the collapsed chat is a slim tab beside the table, so it no longer covers the right player's name. With Opsi open, the chat keeps showing its last 2 lines.

## [1.8.1] - 2026-11-22
### Fixed
- On a phone held sideways, chat no longer covers the table. Collapsed, it is a small CHAT tab next to Opsi with a dot for new messages. Opened, it is a narrow drawer on the right, and the pool, the hand, the claim buttons and every seat stay visible. The quick reactions scroll in one row.

## [1.8.0] - 2026-11-22
### Changed
- Single player is gone; the game is online only. The front menu has two buttons, Buat room and Gabung room, plus Lanjut room when a seat is still held. To play alone, make a room and turn on "Isi pakai bot". A refresh brings you back to the room.
- Dev mode is removed for players.
### Added
- Chat in online rooms. A panel at the top right, under the Angin meja and Kim card, shows the last 2 messages and opens like Opsi to read the rest, type a message (up to 120 characters) or send a quick reaction. Reactions no longer pop up on the table, only in the chat. The last 50 messages stay with the room and are deleted with it.

## [1.7.2] - 2026-11-22
### Fixed
- On a landscape tablet the discard pool stays readable. Before, tiles shrank once the pool reached its second row. The pool now picks its columns and size from the space it really has, solo and online.
- On a short screen the Hu receipt and the Klasemen akhir scroll inside, and their buttons (Lanjut, Ke menu, Main lagi) always stay visible at the bottom.
- The account panel in Main bareng no longer squeezes on a tablet: name and buttons on top, host quota and reset below, the news checkbox last.
- After logging in, the old "Masuk pakai Google dulu, baru buat room." note goes away.

## [1.7.1] - 2026-11-22
### Changed
- Every text in the game is rewritten to sound like a person, not a manual. It is short and relaxed, says "kamu" only where it's needed, has no slogans, and every error says what to do next. Rule explanations keep every fact. The menu tagline is "Mahjong Indonesia di browser", the side panel is "Opsi", the leave button is "Ke menu" everywhere, and the WhatsApp invite says "Yuk main maciokYU! bareng.".
- The Privacy, Terms and Delete Account pages use the same plain voice. No fact changed.
- The site has a description for search results and link previews.

## [1.7.0] - 2026-11-22
### Changed
- The admin panel is rebuilt with four tabs. Ringkasan shows player and match numbers with a 30-day chart. Pemain lists every player with search, filters, sorting, paging, the Premium switch, "Unduh CSV" and copying the emails of players who asked for news. Pengaturan groups the settings with explanations, a banner preview and who changed what last. Riwayat perubahan lists every settings and Premium change. The front menu shows an "Admin" button to the owner only.
### Docs
- `COPY.md` sets the voice for all player-facing text: relaxed, almost no pronouns, no slogans.

## [1.6.0] - 2026-11-22
### Fixed
- Online Tay now matches single player. In a Kim match every Hu reads the Ada KIM column, as the house rule says. Before, online read the Tanpa KIM column for a hand without Kim, so some hands scored higher online (for example 44 instead of 29 Tay). Rooms already playing keep their old scoring until the match ends.
### Changed
- The online Hu receipt is the same as in single player. It shows the Tay column, the winning hand by set with flowers, numbered patterns with the minimum-Hu check, Round Score, Kong lines, "Total game Hu + Kong" and the running standings. Reactions, the ready strip and "Lanjut" stay.
- Online Kong koin show on the scoreboard as soon as the Kong is made, with the "tiap pemain bayar" notice using player names.
- Riwayat saves every online hand with the players' names and the Tay column, not just one row per match.

## [1.5.2] - 2026-11-21
### Fixed
- The admin page (`?admin=1`) was blank. It now loads your login itself and shows "Memuat akun…", the Google login, "Akun ini bukan admin." or the settings, plus "Kembali ke menu".
### Docs
- `FEEDBACK.md` lists every group report with its status, version and the test that guards it, plus lessons to check before each release.

## [1.5.1] - 2026-11-21
### Added
- Online: after the last game of a match, "Klasemen Akhir" opens with the table winner, the ranked totals (koin, Tay, Hu), the Σ 0 check and every game of the match, like in single player. The host can press "Main lagi" from there. Coming back to a finished room opens the standings straight away.
### Fixed
- Online: "Keluar room" after a finished match really leaves. The menu no longer offers "Lanjutkan room" for it, so you don't end up going round between the menu and the last hand.
- Online: players who leave after the match keep their own name in the standings instead of turning into "Bot N".
- Online: "Lihat meja" on the last hand's result opens the table.

## [1.5.0] - 2026-11-21
### Changed
- Online: a host can start 3 matches a day (was 5). Joining someone else's room is still free.
- The allowance text shows when it resets: "Reset 00.00 WIB · 5 jam 12 menit lagi". When the matches are used up, a live countdown "Jatah hari ini habis. Reset dalam 05:12:33" shows in the lobby, on the result screen and in the account panel. It follows the server clock.
- The Terms page no longer names a fixed number of matches.
### Added
- An admin page for the owner (`?admin=1`). It can change the daily match limit, the discard pause, the login requirement, the Facebook button and a short announcement on the front menu without a new release. It can also turn Premium on for a player and copy the emails of players who asked for news.
- An announcement banner on the front menu when the admin sets one.

## [1.4.0] - 2026-11-21
### Changed
- Online: every player now logs in with Google, including friends who join with a code or link and spectators. An invite link opened while logged out asks for login and then joins that room. Single player still needs no login. Rooms already running keep their players.
### Added
- Online: your room follows your account. Log in on another phone or iPad and "Lanjutkan room" takes you back to the same seat. The older device shows "Room ini dibuka di perangkat lain." and can take the seat back with a button.
- Online: "Buat Room" while you still have a room asks "Lanjutkan" or "Buat room baru". Joining another room while seated asks "Lanjutkan" or "Gabung". The old room is only left once the new one works.
- An optional "Kabari saya lewat email soal Premium dan update maciokYU!" box in the account panel, off until you tick it. The Privacy and Terms pages explain it.

## [1.3.3] - 2026-11-21
### Fixed
- Every discard now shows for 1 second before play goes on, whether or not anyone can claim it. The claim popup and the Aktivitas log no longer give away that someone can Jia, Pung, Kong or Hu. This applies online and in single player.

## [1.3.2] - 2026-11-21
### Changed
- The Privacy, Terms and Delete Account pages are shorter and describe exactly what the game does. Room data is deleted about 24 hours after a room goes idle, and "Hapus akun" in the game deletes the account immediately.

## [1.3.1] - 2026-11-21
### Changed
- Online: the host now logs in with Google to create a room and to press Mulai or Main lagi. Friends who join with a code or link still don't need to log in.
- The account row sits inside the online card and fits small phones.

## [1.3.0] - 2026-11-21
### Added
- Online: "Masuk dengan Google" on the online screen. A logged-in host's 5 matches a day are counted on the server, so they hold across devices. The panel shows your name and photo, "Keluar" and "Hapus akun".
- Logging in is optional for now; friends who join a room never need to log in.

## [1.2.0] - 2026-11-21
### Changed
- The game moved to **https://maciokyu.com**. Old links (GitHub Pages and indomahjong.pages.dev) open maciokyu.com and bring your history, settings, name and room seats along. Invite links with a room code keep working.
- The online room server moved to api.maciokyu.com; the old address stays up during the move.
### Added
- A contact address for feedback after a match and in Settings, with links to the new Privacy Policy and Terms pages.
- Privacy Policy, Terms of Service and account deletion pages under maciokyu.com/legal/.

## [1.1.0] - 2026-11-21
### Changed
- The front menu has three choices: "Main sendiri", "Main bareng teman" and "Premium · segera hadir". The Kim, bot level, Akhir tembok and Waktu options moved to the Main sendiri screen, which has a "Kembali" button.
- Phones in landscape show the two main choices side by side.
### Added
- Online: a host can start 5 matches a day, counted from 00:00 WIB. Joining someone else's room is always free. The lobby and the result screen show the host "Sisa N dari 5 match hari ini". For now the count is kept on the device.
- A "maciokYU! Premium" window that says Premium is coming soon. There are no payments yet.

## [1.0.0] - 2026-11-20
### Changed
- The game is now **maciokYU!**: a new logo on the menu and header, new app icons, and a black, cream and red theme. The green table and the tiles stay the same.
- The Hu receipt and the WhatsApp invite use the new name.
- Wind labels on the table, the active player's name and your lobby seat are easier to read.
### Added
- PUNG, KONG, JIA, BUNGA and HU callouts by the seat that makes them, and a short flower burst when someone wins. They show in single player and online, and there is no motion when reduced motion is on.
- Online: quick reactions (👍 😂 😮 😭 🔥 "Ayo cepet!" "Nice Hu!" "Hoki banget!") shown as a bubble by the sender. Other players' reactions can be muted.
- Online: the winning tile is marked on the result screen.
- Online: if the host is offline for 60 seconds or leaves, the host role passes to the longest-seated player.
- Online matches are saved in Riwayat with an "Online" badge and the match totals.
### Fixed
- Online: after a reload, the discards show in the order they were played, including around a Kong.

## [0.9.2] - 2026-11-19
### Changed
- Online: a slow connection now reads "Sinyal lemah".

## [0.9.1] - 2026-11-19
### Changed
- Online: the hand result looks like the single-player one. It has a big HU banner, a chip for how the hand was won, a Tay table without 0-Tay rows plus a total, a coloured koin table and a ready strip with a countdown bar.
- Online: the "Kocok dadu" button is large and gold, and your own row is highlighted.
- Online: bots are named Bot 1–4, because chairs don't match winds once the dealer rotates.
### Added
- Online: a connection indicator shows Online with the ping in ms, Lemot when slow, or Terputus while reconnecting.
### Fixed
- Online: two players can't have the same name; the second "A Liong" becomes "A Liong 2". Lookalike names with extra spaces or invisible characters count as the same name.
- Online: the hand result shows each player's real seat wind after the dealer rotates.

## [0.9.0] - 2026-11-19
### Added
- Install the game as an app: Settings shows "Pasang sebagai aplikasi" (Android) or the Add to Home Screen steps (iPhone). The app opens full screen.
- The screen stays on while you play ("Layar tetap menyala saat main", on by default).
- Online: when it becomes your turn and the tab is in the background, the tab title blinks "Giliran Anda!", a sound plays and Android phones vibrate.
- Online: "Main lagi" lets the host start a new match with the same people in the same room, starting with the seat dice.
### Changed
- Phones: your hand fills the screen width with bigger tiles, side players' sets and flowers stay on the table, and long names are shortened with "…".
- iPad: the top player and the Kim label sit inside the table and the discard area uses the space.
- Wide landscape phones show the green table panel.

## [0.8.0] - 2026-11-19
### Added
- "Susun otomatis" toggle by your hand. Turn it off to arrange tiles yourself by dragging; a new tile goes to the right end, and every new hand starts sorted.
- Online: a "Waktu hampir habis!" countdown shows in the last 5 seconds of your turn or claim.
- Online: after a hand, every player presses "Lanjut"; the next hand starts when everyone is ready or after 120 seconds. Offline players and bots count as ready.
- Online: at the start of a match every player rolls three dice for their seat. Highest total sits at Dong (first dealer), then Nan, Xi, Bei; ties roll again.
- Online: the host can let a bot play for an offline player ("Ganti bot"). The player gets the seat back when they return.
### Changed
- Bots take 1.5–3 seconds to discard and 1–2 seconds to claim, online and in single player.
- Phones in landscape get a compact table layout; the hand no longer covers the board.

## [0.7.2] - 2026-11-16
### Changed
- House rule (players, 2026-11-16): Kim may be discarded, but nobody can claim a discarded Kim. That means no Jia, Pung, Kong or Hu on it. The Turnamen preset keeps the PDF ban.
- House rule: choosing "Tanpa Kim" sets Min Tay to 3; a Kim mode sets 5. The room host can still change it.
- Saved settings move to the house rules once; an explicit Turnamen choice is kept.

## [0.7.1] - 2026-11-16
### Changed
- A Kong claimed from a discard now opens the hand: a self-draw scores Ce Mo instead of Ce Mo Pu Ciu Jen, and a discard win no longer scores Mun. It still counts for Sam/Si Am Kang. A Kong you draw yourself keeps the hand concealed. (Players, 2026-11-16; the Mun part waits for the group's confirmation.)
- Every Kong button and message says just "Kong"; the Riichi term "Kakan" and the word "Ankong" are gone.
- Sok tiles use only green and red, so they no longer look like Tong.
- Pung, Kong, Jia and flower tiles beside each player are bigger and upright; the side seats show one set per row.
- The online name field suggests "A Liong".

## [0.7.0] - 2026-11-16
### Added
- **Main bareng teman** (online multiplayer). Create a private room, invite friends with a 6-character code or a link, and share it to WhatsApp. Empty seats can be filled with bots.
- Room rules the host can change in the lobby: Kim mode, Min Tay, turn time (5 s to 60 s, or no limit), the 90-minute limit, bot level and spectators.
- A turn timer. When it runs out, the just-drawn tile is discarded and a claim counts as a pass. Bots never take over a player's seat.
- Automatic reconnect and "Lanjutkan room". A seat is kept when a player drops out, and an Offline/AFK badge shows on the table.
- A "Cara undang teman" guide in the online menu and the lobby.
- The game is now also at indomahjong.pages.dev.
### Security
- Hidden tiles never leave the server: each player receives only their own hand, and every hand is shuffled with fresh cryptographic randomness.

### Docs
- Recorded the players' multiplayer decisions in `BACKLOG.md`.
- Added the multiplayer turn-timer house rule and the room form fields.
- A Pung/Jia claim can't be undone when the timer runs out; which tile is then discarded is still an open question for the players.
- Multiplayer claim prompts appear only when the claim is possible.
- Added a subtle visual polish item to the backlog.

## [0.6.5] - 2026-11-15
### Changed
- The dice are rolled only at the start of a match; later hands deal straight away.

## [0.6.4] - 2026-11-15
### Added
- Guzheng tea-house background music.

## [0.6.3] - 2026-11-15
### Fixed
- A selected tile no longer lifts a second time when hovered or focused.

## [0.6.2] - 2026-11-15
### Fixed
- Music follows the volume slider, and zero volume stops it completely.
- Sound effects recover after the browser tab returns to the foreground.

## [0.6.1] - 2026-11-15
### Added
- Background music and three separate volume sliders.
### Changed
- Sound effects are quieter.
### Removed
- The 3D table view.

## [0.6.0] - 2026-11-14
### Added
- OPTION panel.
- Difficulty can be chosen from the menu.
- Three dice.
### Changed
- The table shows a framed discard area.

## [0.5.11] - 2026-11-14
### Fixed
- A Kong made from a concealed triplet stays concealed.
- The Hu hand is grouped by set.

## [0.5.10] - 2026-11-14
### Fixed
- The central discard pool shrinks to fit late in a hand.

## [0.5.9] - 2026-11-14
### Changed
- The 8 Sok tile uses printed-set art with leaning middle sticks.

## [0.5.8] - 2026-11-14
### Fixed
- Pyong Pi now stacks with Tjit Tuei.

## [0.5.7] - 2026-11-12
### Changed
- A Kong's koin are paid immediately by every other player.

## [0.5.6] - 2026-11-12
### Added
- Developer mode for troubleshooting scoring.

## [0.5.5] - 2026-11-12
### Changed
- Round Score is counted in koin instead of "x2 points".

## [0.5.4] - 2026-11-12
### Changed
- Ce Mo / Mun hands are worth double points.

## [0.5.3] - 2026-11-12
### Added
- Kim indicator on the table.
### Changed
- The dealer always rotates.
### Fixed
- Restored the discard pool.

## [0.5.2] - 2026-11-12
### Changed
- UI polish: flat table by default, themed menu, and discards shown per player.

## [0.5.1] - 2026-11-12
### Fixed
- The dealer rotates after every Hu in the 16-game match.

## [0.5.0] - 2026-11-12
### Added
- Table info and a total point table.

## [0.4.9] - 2026-11-12
### Fixed
- Flower and season scoring follows the rulebook.

## [0.4.8] - 2026-11-12
### Added
- Switchable table view: 3D tilted or flat.

## [0.4.7] - 2026-11-12
### Fixed
- A claimed meld's tile lies sideways without overlapping its neighbours.

## [0.4.6] - 2026-11-12
### Fixed
- Resolved rules after research: Am Kang, Thi Fu, Se Sam Pu Tat and Ce Chiong Kong.

## [0.4.5] - 2026-11-12
### Fixed
- Tuei Tuei is no longer affected by the pair.

## [0.4.4] - 2026-11-12
### Added
- Tay ranking.
- Fixed 16-game matches.
### Changed
- Valued-pair rule.

## [0.4.3] - 2026-11-12
### Changed
- Single Kim setting.
- One-row header on phones.
- Larger table on big screens.

## [0.4.2] - 2026-11-12
### Added
- Opening dice.
- 16 and 16++ matches.
- Tay totals and a tile counter.

## [0.4.1] - 2026-11-12
### Added
- Tilted 3D table.
- Real wall depletion.
- Player house rules.

## [0.4.0] - 2026-11-12
### Added
- Timed matches.
### Changed
- Refined the 3D table.

## [0.3.0] - 2026-11-12
### Added
- Kim can be played with natural tiles, with a Bo KIM option.
- Continuous rotating matches.

## [0.2.0] - 2026-11-11
### Changed
- Polished the public game interface.
- The release version is shown in the game.

## [0.1.0] - 2026-11-10
### Added
- First release: Indonesian Traditional Mahjong (ITM / YDSP) casual web edition.
- Readable feature guide, plus tighter play, history and Tay calculator.
- Practice mode opened from a menu, with a coach that points out the legal action.
- Better practice pacing, new tile artwork and rule verification.
- Animated table actions; match scoring follows the pregame choices.
### Fixed
- Bonus tile colors and flower order match the supplied reference.
