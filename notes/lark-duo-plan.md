# Lark Duo: two iPads, one beat

Started 16 Dec 2026 with Mario. **Step 1 built (branch `lark-duo`): a sound link test bench in
Mic check.** Nothing of Duo itself yet.

## The idea (Mario, 16 Dec 2026)

Two iPads make one beat in Lark's Studio (or song mode). One iPad plays the sound; the other adds to
the beat from the other side of the table, live, while it plays. It is a middle step before the game
server (`notes/game-server-plan.md`): the two-seat version of `notes/lark-studio-together-plan.md`, with
the host iPad standing in for the TV and the server. It is its own branch and PR, separate from Gear.

**It has to work out and about, with no network** (Mario: not comfortable requiring Wi-Fi).

## How two iPads can talk, from a web page (checked 16 Dec 2026)

- **Bluetooth: no.** Safari (and so every iPad browser) has no Web Bluetooth, and WebKit does not plan
  to add it. Where it exists, a web page can only connect to a gadget; it can't be found by another
  device, so two iPads could not reach each other anyway.
- **Wi-Fi without a router:** Apple's own iPad-to-iPad Wi-Fi (AirDrop, AirPlay) needs no router but only
  native apps can use it. iPads can't create an ad hoc network. **Personal Hotspot** makes a real
  network, but Apple says its clients aren't guaranteed to reach each other, and since iOS 18 every
  client gets 192.0.0.2 and multicast doesn't arrive, which likely breaks Safari's WebRTC finding the
  other iPad (it uses mDNS). Worth a test. A pocket travel router works (no internet needed).
- **Sound: yes.** Works in Safari with the mic Lark already uses. Slow: ggwave (MIT) does 8-16
  bytes a second, ultrasound from 15 kHz; Undertone sends messages offline in the browser this way.
- **The plan:** sound always works, so it carries pairing and, with no network, the edits. When the two
  iPads can also reach each other over Wi-Fi (home, a travel router, maybe a hotspot), a WebRTC data
  channel whose handshake (about 150 bytes) goes over sound carries the rest, fast.

## Duo's shape (proposed, not yet decided)

- **Host** holds the beat, makes all the sound, owns tempo, play and the song order. **Guest** shows the
  same Studio, silent; its taps change the shared beat and the host plays them on the next pass.
- **Edits are "set", not "toggle"** (step 5 of the kick on), so two people can't fight over a step;
  each iPad's Undo takes back its own last change.
- **Timing over sound:** the host sends a short "bar starts now" ping; the guest's playhead follows
  it. Live jamming can't go over sound (too slow): the guest plays its own taps on its own speaker,
  kept in time by the pings, and Record writes them in, snapped to the grid, as edits.
- **Joining:** both start from the same beat (a starter, or the host sends its beat: about 50 bytes a
  part, a few seconds).

## Step 1: the sound link test (built 16 Dec 2026)

In Mic check, "Duo test · talking by sound" (collapsed). Both iPads open it with the same settings; one
sends a message or ten numbered test messages, the other listens and counts.

- **The modem** (in Lark, no library): each byte one symbol, two tones at once (high four bits: one of
  16 tones in a lower group; low four bits: one of 16 in an upper group), 93.75 Hz apart, 5 ms fades.
  **Ultrasound** 15-18 kHz or **Bird song** 2.8-5.8 kHz; **Steady** 64 ms a symbol (~15 bytes/s) or
  **Quick** 32 ms (~30 bytes/s). A message: preamble 0F F0 0F F0, a length byte, up to 32 bytes, CRC-16
  (CCITT-FALSE). Damaged messages are dropped and counted, never delivered.
- **The listener:** Goertzel on each group's 16 tones over a Hann window (2048 or 1024 samples) every
  quarter symbol; a symbol counts when its tone is 2.5× the next loudest of its group (power).
- **Music:** Lark's master has a new top filter, wide open, closed to 14 kHz while the test listens for
  ultrasound with "Play the Studio beat while listening" on. The tones go straight to the speaker.
- **Tests (made-up recordings):** clean at both bands, speeds and 44.1/48 kHz; ultrasound over a loud
  beat, in a noisy room, with echoes, through a speaker fading above 16.5 kHz; bird song over a normal
  beat; a damaged message dropped. End to end through Chrome's fake mic: 10 of 10 (ultrasound steady,
  bird quick).

**To measure on the two iPads:** how far apart; with the listening iPad playing a beat; ultrasound vs
bird song; steady vs quick; whether the children hear the ultrasound; how much quieter the music gets
while the mic is on (iOS lowers it in play-and-record).

## Next

1. Mario runs the test on the two iPads and reports what works.
2. The Wi-Fi check: the WebRTC handshake over sound, then a ping over the data channel, at home and on a
   hotspot.
3. Decide Duo's shape from the numbers, then build it.
