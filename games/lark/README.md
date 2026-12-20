# Lark — beats and tunes (PWA)

A static, installable web app. No build step, no dependencies, no server code.

```
index.html               the whole app: studio, pitch detector, note splitter, matcher, UI
sw.js                    service worker (offline)
manifest.webmanifest     install metadata
icons/                   192, 512, maskable, apple-touch, 28 launch screens
```

## Learn (added 2 Dec 2026)

All the teaching, for an 8-year-old: plain words, nothing timed, replays free.
Two tracks on one map that meet at real songs, plus Play together.

**Melody track**, in Kodály order, one new note per stop (do is C):

| Stop | New | Tunes |
| --- | --- | --- |
| 1 | sol, mi | See-saw, Cuckoo, Doorbell, Hello hello |
| 2 | + la | Rain rain, Lucy Locket, Bounce, Swing high |
| 3 | + do | Down the stairs, Bell tower, Ice cream truck, Rocket |
| 4 | + re | Hot cross buns, Mary had a little lamb, Three steps up, Over the hill |
| 5 | the five-note scale | Twinkle, Old MacDonald, Kite, Mary (whole verse) |
| 6 | + fa, ti | Frère Jacques, Up the ladder, Ode to Joy, Twinkle (whole line) |

Traditional tunes are public domain; the rest are short originals. The suite
checks that every tune uses only the notes of its stop and the ones before.

- **A round:** Lark plays the tune while its notes light up; "I'm ready" hides
  them; the player hums or whistles it (the mic check's splitter), or plays it
  on the keys. Judged by shape in any key (the mic check's matcher). Every note
  right wins; on the keys in Lark's own key it is gold. The result draws the
  tune's notes as rings and the answer as coloured dots, and names the first
  thing to fix in a child's words ("after note 2, the tune goes down").
- **How tunes are drawn grows:** stops 1–2 dots, 3–4 on a staff, 5 with
  do-re-mi under the notes, 6 with letter names and the treble clef.
- **Moving along:** any stop can be opened any time; three wins in a row (a
  miss doesn't break the row) move the player to the next stop.
- **Songbook:** every tune won, drawn at the furthest level reached; hear it,
  play it again, or **Open in Studio**, which makes a beat with the tune in the
  melody lane (two steps a beat when it fits, a 7-note lane when it has fa or ti).
- **Review:** a won tune comes back after 1, 2, 4, 8, 16, 32 days (Leitner
  boxes); a missed review starts over.

**Rhythm track** (added 2 Dec 2026), the tune game for beats, one new idea per stop:

| Stop | New | Said as |
| --- | --- | --- |
| 1 | steady beat | ta |
| 2 | pairs | ti-ti |
| 3 | rests | sh |
| 4 | long notes (two beats) | ta-a |
| 5 | fast notes | ti-ka-ti-ka |
| 6 | swing: pairs long-short | ti-ti, with "Swing" on top |

- Lark plays one bar (16 steps); every sound is a held note as long as it is
  written, so ta-a sounds long. The rhythm staff under it is drawn as it plays:
  one line, notes with stems, beams for pairs and fast notes, open heads for
  ta-a, rests, and the words to say under each.
- **Write it:** tap steps on a 16-step grid; the rhythm staff underneath writes
  itself as you tap (Mario's idea, 1 Dec 2026). Exactly right wins.
- **Tap it / Clap it:** four clicks, then one silent bar to play it in, on a big
  pad or by clapping into the mic. Claps are heard as sharp rises in loudness
  (at least 14 dB in 5 ms frames, 90 ms apart). A steady lateness is forgiven,
  measured on the sounds that fall on a beat; then each sound must land within
  0.45 of a step. Played in time wins gold.
- Three wins in a row move on, as on the melody track.

**Songs**, where the tracks meet: See-saw, Hot cross buns, Mary had a little
lamb, Lucy Locket, Twinkle, Frère Jacques and Ode to Joy, written as real
notation (treble clef, 4/4, open and filled heads, flags, beams, dots, bar
lines). Notes are judged by shape as in the tune game; lengths by the gap from
each note to the next, after finding the player's own speed (the median), each
within 28%. Both right wins; on the exact keys, gold.

**Play together** (Mario's idea, 2 Dec 2026): the iPad goes round 2–6 named
players. Only the tune or the beat passes from one to the next; how each player
makes it, and how each answers, is their own choice.

- **What to copy:** a tune, a beat, or both (notes and their lengths).
- **Who makes it up:** Lark (a tune from the stops already open, a rhythm from
  the rhythm track, or one of the Songs) or any player, who hums, whistles,
  plays the keys, taps, claps or writes it on the grid. Lark writes down what
  it heard, plays it back cleanly and asks "Is this it?" before it is passed
  on. A hummed tune is written in the plainest key near where it was sung (a
  whistle comes down onto the staff); a tune on the keys keeps its keys.
- **Copy the leader:** everyone copies the same one; the scores come at the end
  together, best on top, each version playable.
- **Telephone:** each player copies the one before. At the end, the first and
  the last side by side, how much of it survived, and every step to play back.
- A "Pass it to …" screen between turns shows only the next name, so nobody
  sees the last answer. If Lark heard nothing, it isn't a turn: try again.
- **Scores:** a tune by shape in any key (notes right, half for close, a little
  off for extras); copying exact keys counts only when both sides were exact
  (Lark or the keyboard) and the answer was on the keys. With lengths, 60%
  notes and 40% lengths. A beat by sounds landed, half off for each extra. A
  new build never reloads in the middle of a game.

Saved under `lark:learn:v1`: `{v:1, stop, maxStop, streak:{stop, n}, tunes:{id:{won, gold, wins, tries, box, due}}, rstop, rmax, rstreak, rh:{id:{won, gold, wins, tries}}, songs:{id:{…}}, together:{names:[2–6], what, setter, how}}`.
Play together keeps only the players' names and the last game set up; scores are not kept.

## Gear (built 14 Dec 2026, for Christmas Day)

Lark coaches the real instruments: a Teenage Engineering **PO-12 Rhythm**, an
**M-VAVE FM-1** and an **Arturia MiniLab 3**. Lark shows what to play, the child
plays it on the gear, and Lark listens through the mic (Safari has no Web MIDI,
so listening is the only way in). **Done** is always there for when Lark can't
hear. A grown-up is always with the child, so "Grown-up" notes sit beside the
kid's steps. Decisions and build order: [`notes/lark-gear-plan.md`](../../notes/lark-gear-plan.md).

- **Hidden until 25 Dec 2026** by the iPad's own clock (the gear may be a
  present), or until "Show the Gear tab now" is ticked in Mic check (also on
  the Gear tab's Grown-ups page).
- **The instruments are prizes** (Mario, 16 Dec 2026). Only the PO-12 comes out
  on Christmas Day. Four stages: the drum machine (PO-12), the speakers (a pair
  of PreSonus Eris 3.5, added 19 Dec 2026), the synth (FM-1), the big keys
  (MiniLab 3). When every adventure of a stage has its sticker (Done counts),
  the next present appears on the map, wrapped, with a hint ("It makes your
  drums big and loud…"), never its name; a grown-up unwraps it (two taps) once
  the real one is in the child's hands, and its adventures appear. Stages after
  the next stay hidden, and the Grown-ups page shows only the setups for what
  is already unwrapped. Mic check has the grown-up's controls: what's
  unwrapped, Unwrap the next present now, Wrap the last one up again. Saved
  progress from before the speakers (`v:1`) is renumbered on load: its FM-1
  stage becomes 3 and MiniLab 4, and the speakers count as unwrapped with the
  FM-1. The blob is `v:2`; an older build that meets it goes read-only.
- **The speakers** (Big Sound): Meet the speakers (the active one has the
  switch, the light over the knob, AUX IN and the headphone socket on its
  front), Plug in the PO-12 (its right-hand jack into AUX IN), Robot struts BIG
  (pattern 3 again, Lark listens; re-teach the drums if Lark mishears through
  the speakers), Just right (loud enough to talk over). Once the FM-1 is out,
  Setup B puts it into the RCA inputs on the back: the Eris mixes its front
  and back inputs, so both play at once, and the band plays through them.
- **After the last present: the computer** (Mario, 18 Dec 2026), pointed at but
  not built. Once the MiniLab is unwrapped the map hints at "one more surprise,
  one day" without naming it. When every adventure has its sticker, the map
  shows the computer and GarageBand, with nothing to unwrap ("Ask your
  grown-up"). The sticker wall gets its space, and the Grown-ups page gets "What
  comes next": GarageBand on the Mac, the MiniLab by USB-C, the PO-12 and FM-1
  recorded one track at a time, Lark's takes as a first track. Those adventures
  become the next present when they are written.
- **Eleven adventures, 43 missions**, any one open at any time once unwrapped,
  "Carry on" to the next, a sticker per adventure (gold when Lark heard every
  mission it can). The drum machine: Meet the PO-12, Robot Beat, Your beat in
  Lark, Record your beat. The speakers: Big Sound. The synth: Meet the FM-1, Space Melody, Two-Person
  Space Band, Your tune in Lark, Record the band. The big keys: Big Keys. In
  detail:
  Meet the PO-12 (wake it, the drums, 80/120/140, Teach Lark your drums),
  Robot Beat (six beats, each in its own PO-12 pattern 1-6, plus your own in 7),
  Meet the FM-1 (find C, OCT− and OCT+ together to reset, sound hunt, A sound
  Lark can hear, put an FM-1 note into a Studio pad), Space Melody (Learn's
  See-saw, Rain rain, Rocket, Hot cross buns, Twinkle, Frère Jacques; name your
  spaceship), Big Keys (MiniLab 3 into the FM-1 over 5-pin MIDI and a **TRS Type
  A** adapter; unplug it and the MiniLab is silent), Two-Person Space Band
  (Lark conducts: Intro 4 bars, Space 8, Twist 4, End 2; then swap jobs),
  Record & Name, and Bring it into Lark.
- **Drawings** are original, not photos, but laid out like the real things
  (checked against photos and Teenage Engineering's diagram, 18 Dec 2026). The
  PO-12: a wide screen on top; sound, pattern, bpm and green knobs A and B in a
  row; keys 1-16 in fours; funct, FX, play and write down the right: all 23
  buttons, each named. A PO-12 card per drum with its keys lit. The FM-1: four
  knobs and OCT− OCT+ on the left, a square screen, KNOB1-4 and twelve buttons
  on the right, and its 27 keys as they are: rubber pill buttons in two rows
  laid out like a piano, F to G, 16 below and 11 above (OP1-OP6, PIT, GLO,
  MONO, POLY), not piano keys. C, E, G and the FM-1 tunes are marked on those
  buttons; the MiniLab's tunes on piano keys. Find C finds it by OP4. And the
  cable picture.
  Lark's rows go to PO-12 sounds kick 1, snare 2, hat 3, open hat 4, clap 9,
  tom 11 (the names in the PO-12's guide). Nothing depends on the FM-1's
  firmware menus.
- **PO-12 beats by ear:** drum hits are sharp rises in loudness (9 dB over the
  last 50 ms, above a gate 36 dB under the loudest moment, 75 ms apart). The
  PO-12 plays at its own tempo and the child presses PLAY whenever, so Lark
  tries every tempo from 72 to 150 bpm (0.25 apart) and every starting point,
  and scores whole loops: steps heard, less twice the extras, less the missing.
  Ties go to the reading where the drums land where the beat wants them, then
  the tightest fit, then the tempo nearest 80/120/140. Won when every whole
  loop heard (two at least) is perfect; Lark stops early once it has.
  Listening lasts up to 10 s. The range keeps out the same hits read at double
  or half speed. The same rhythm on other drums (Robot walks and Boom cha;
  Robot struts and Robot dance) counts as right, but not gold.
- **Teach Lark your drums:** the child puts one drum on 1 5 9 13 in a spare
  pattern (13 clap, 14 kick, 15 snare, 16 hi-hat) and Lark listens for 5 s.
  A hit's fingerprint is its loudness in 8 bands (30 Hz to 16 kHz) over the
  first 2048 samples, less the mean; a drum's is the median of its hits. Later
  hits take the nearest taught drum; untaught, Lark guesses low, middle or high
  by brightness. Gold: at least 85% of the hits named right, and every drum
  that plays alone somewhere heard by name.
- **FM-1 by ear:** tunes through Learn's note splitter and matcher, unchanged
  (gold on the same keys in any octave); A sound Lark can hear checks a held C
  for clarity (half the loud frames voiced, steady to 60 cents) and names it.
- **The band:** Lark listens for the first drum (15 dB over the quietest moment),
  then counts bars by the clock at the tempo picked (80/120/140), with four
  beat dots and the section's name. It doesn't judge. Start now skips listening.
- **Record & Name:** up to 60 s from the mic, trimmed to the music, a name and
  one of eight covers; kept in IndexedDB `lark-gear`, store `songs`, as 16-bit
  samples. Play, share as a WAV, delete (asks first).
- **Bring it into Lark:** a PO-12 beat becomes a new Studio beat (its tempo from
  the steadiest grid, 72-150; the bar starts on a kick, kicks early, the gap at
  the end; a drum kept where it was heard in half the loops; a hi-hat under a
  kick or clap found by its extra fizz, 3 dB over that drum alone, but not under
  a snare, which is just as fizzy). An FM-1 tune goes into that same beat's
  melody lane (7 notes) through the Studio's own Hum a melody code, with Undo.
- **Grown-up: send this take** shares the last recording as a WAV, so the ear
  can be tuned from the real PO-12 and FM-1 after Christmas Day.
- **Grown-ups page:** Christmas morning, Setups A (no wires), B (speakers, one
  instrument per cable), C (MiniLab to FM-1, Type A, channel 1) and D (FM-1
  through the PO-12 on SY0), helping Lark hear, and a note of the FM-1 firmware.
- **Printed booklets** (Mario, 19 Dec 2026): one per present, to put in with
  it, so the child can follow the steps on paper. Mic check → Booklet 1-4
  opens a print view over Lark (Print, Close). Each is built from the same
  missions, drawings and Grown-ups sections as the screen, so they can't drift:
  a cover (name line, how it works, a sticker circle per adventure), a page or
  two per adventure (a tick box per mission; PO-12 cards, FM-1 buttons and
  tunes as letters; tables for the drums and the band's song plan; lines to
  write names in), "Lark can listen on the iPad" or "On the iPad, with Lark"
  where Lark's ears are needed, the next present's hint (never its name), and
  a grown-ups' page with that present's setups (`GROWN[].book`). Colour,
  US Letter or A4; about 13, 6, 16 and 5 pages. "For a print shop" adds 7 mm
  each side for a binding, "My own beats" (blank PO-12 cards) or "My own
  tunes" (letter boxes and outline keys to colour) pages, and a back cover;
  the PDFs made for Mario pad those to a multiple of 4 (20, 8, 20, 8 pages).

## Duo test: talking by sound (16 Dec 2026)

Step 1 of Duo, two iPads making one beat with no network
([`notes/lark-duo-plan.md`](../../notes/lark-duo-plan.md)). In Mic check, "Duo test · talking by
sound": one iPad sends messages as tones, the other listens and counts them. Ultrasound (15-18 kHz) or
Bird song (2.8-5.8 kHz); Steady (~15 bytes/s) or Quick (~30). Each byte is two tones at once from two
groups of 16, 93.75 Hz apart; a message is a preamble, a length, up to 32 bytes and a CRC-16. The
listener runs Goertzel filters every quarter symbol. Lark's master gained a top filter, open at 20 kHz,
closed to 14 kHz while the test listens for ultrasound over a beat. Nothing else uses it yet.

## Studio (added 1 Dec 2026)

Pure play: no lessons, no scores, no prompts. Teaching will live in Learn.
One screen, top to bottom:

- **Transport**: Play/Stop (loops the part on screen), **Play song** (once there
  are two bars or more), tempo (60–180), swing, Undo, My beats, the beat's name.
- **Songs** (added 9 Dec 2026): a beat is made of **parts**, each one bar of 16
  steps, played in an **order** shown as a strip of lettered, coloured chips
  (A B B C…); the same letter is the same part, so a change to it changes every
  bar it plays in, and the part bar says so. Tap a chip to edit that part.
  **+** adds a new part as a copy of the one picked (never a blank canvas);
  **Same again** plays the picked part once more; **+ Empty part**; **Remove**
  takes a bar out (and its part, if nothing else plays it). To move a bar,
  **hold its chip** for a moment until it lifts and drag it along the strip;
  the others part to show where it will land, and the strip scrolls itself near
  either end. Pulled up or down off the strip it shows ✕, and let go there the
  bar is taken out. A quick tap still picks a bar and a quick swipe still
  scrolls; a mouse just drags (dragging added 9 Dec 2026, replacing ◀ ▶).
  Parts can be named (Intro, Verse…). Tempo, swing, the lane, the synth, the
  pads and the mutes belong to the whole song. **Play song** plays the order
  once from the chip picked, and the screen follows it bar by bar; tapping a chip
  while it plays jumps there. Up to 24 parts and 80 bars (about 2.7 minutes at
  120 bpm). Every change, including adding, moving and removing bars, can be
  undone. This is also the format the planned table version of the Studio will
  share between devices (`notes/lark-studio-together-plan.md`).
- **Drums**: a 16-step grid, six synthesized sounds (kick, snare, clap, hat,
  open hat, tom), plus a row for each filled hum pad. Tap a row's name to mute it.
- **Melody**: a 16-step lane over two octaves, played by the synth. Its size
  is a switch (2 Dec 2026): **5 notes** (pentatonic, as in Chrome Music Lab's
  Song Maker: no wrong cells), **7 notes** (the major scale) or **12 notes**
  (every key, clashes included). Switching keeps every note the new lane has and
  moves the others to their nearest neighbour (Undo brings them back).
  **Hum a melody** listens, splits the hum into notes with the mic check's
  splitter, and writes them in: timing from the gaps between notes, or from the
  beat itself if it is playing (hum along; the old melody is silenced while
  listening); the key shift is the one where the hum lands closest to lane
  notes, so a tune keeps its exact shape. With 12 notes nothing is snapped.
- **Synth**: Soft (triangle), Bright (two detuned saws), Buzzy (squares an
  octave apart), through a low-pass filter; Tone, Ring (release), Volume.
- **Hum pads**: four pads recorded from the mic (up to 2 s, trimmed to the
  sound, faded, normalized). A hummed pad is named for its note ("Hum E4"); a
  clap has none. Each filled pad is a drum row and a keyboard instrument, pitched
  from its own note.
- **Keyboard**: C4–B5, multi-touch, slides between keys; the lane's notes are
  marked with their colours. **Play into the melody** writes what you play into
  the lane (snapped to the nearest lane note) and pad taps into the drums; while
  the song plays, into whichever part is sounding (a note played late in a bar
  lands on the next part's first step).
- **My beats**: every beat is kept automatically; New beat; five starter beats
  (boom bap, four on the floor, rock, dembow, slow and sleepy: common drum
  patterns, original melodies) and a starter song (A little song: intro, verse,
  chorus, played A B B C B C A) so nobody starts from an empty grid; open;
  delete (asks once more). An untouched new beat isn't kept. **Open in Studio**
  from Learn makes a beat from the tune; a tune longer than a bar carries on
  into more parts.
- **Share**: **Make a sound file** renders the beat four times through (one
  part), or the whole song once, with an OfflineAudioContext, using the same
  code that plays it live, into a 16-bit WAV; **Share it** (Web Share with
  files) or **Download**.

Timing is a lookahead scheduler (Chris Wilson, "A Tale of Two Clocks"): a 25 ms
timer queues each step due in the next 120 ms on the audio clock. All sound goes
through a master gain and a gentle compressor. While a beat plays the screen
stays on (Wake Lock, iPadOS 18.4+ in home-screen apps), and the audio session is
`playback`, so the ring/silent switch doesn't mute it. Recording switches to
`play-and-record` and, in the Studio, the mic is let go right after, so playback
returns to full volume.

Recording uses an AudioWorklet (a ScriptProcessor where there is none) that hands
raw samples over only between start and stop.

## Mic check

### What it is for

The game will play a short tune; the player memorizes it and hums or whistles
it back, in any key. Later the same tunes carry notation and theory: the dots
the game draws for a tune are a staff from day one, and get lines and names
when the player is ready.

**This first build is the mic check**, not the game. It answers one question on
the real iPad: can a home-screen web app hear a child hum well enough to tell
which notes they meant? It shows:

- the note being heard right now, how loud and how clear it is, and a scrolling
  pitch trace;
- **Hum anything**: the notes the splitter found in a take;
- **Try a tune**: five public-domain children's tunes (See-saw, Rain rain, Hot
  cross buns, Mary had a little lamb, Twinkle). Lark plays one, then listens,
  and scores the hum note by note, in whatever key it was hummed;
- **Tuning knobs** for the splitter and the scoring, saved on the device;
- **This iPad**: whether it is running as a home-screen app, whether the
  audio-session control exists, whether the mic's voice processing really
  turned off, and how fast pitch detection runs. **Copy the last take** copies
  the pitch numbers of the last take (no sound) to paste into a chat.

Nothing is recorded or sent. Sound is turned into numbers frame by frame and
dropped.

## How it hears

1. **Pitch per frame.** The McLeod Pitch Method (McLeod and Wyvill, 2005), the
   method the MIT-licensed `pitchy` library uses, written out inline. 2048
   samples per frame, one frame per screen refresh, 65 Hz (a low adult hum) to
   2600 Hz (a high whistle). It also gives a 0–1 "clarity": high for a steady
   hum, low for breath and noise.
2. **Notes from the pitch track.** A note is a run of clear, loud-enough frames
   that stays within 70 cents of its own middle. A run also ends at silence or
   at a volume dip (a new "mm"), which is the only way two notes of the same
   pitch can be told apart. Runs shorter than 110 ms are slides between notes
   and are dropped. Octave slips are corrected; a note that drifts is kept
   whole. Defaults follow Essentia's PitchContourSegmentation (60 cents,
   0.1 s), loosened for children. Essentia itself is AGPL and a large WASM, so
   only its parameters are borrowed.
3. **Comparing with the tune.** By shape, never by key: every way of lining up
   a sung note with a tune note suggests a key shift; for each, the notes are
   aligned allowing a missed or an extra note (edit distance, as query-by-humming
   systems do), and the cheapest alignment wins. Then each tune note is right
   (within 60 cents), close (within 120), off, or missed, and each step between
   notes is checked too.

## iPad details it handles

- The mic is asked for on a tap, with echo cancellation, noise suppression and
  auto gain all off (they are tuned for calls and flatten sung notes).
- `navigator.audioSession.type` is set to `play-and-record` before capture and
  back to `playback` after, or playback stays at call volume.
- The page never changes its URL or hash while listening: in home-screen mode
  WebKit asks for the mic again on every navigation.
- The mic is let go when the app goes to the background (iPadOS mutes it
  anyway) and turned back on with a tap.
- A new build switches in only when nothing is playing or listening.
- No double-tap zoom where Lark plays (14 Dec 2026): Safari zoomed on a quick
  double tap on the keys despite `touch-action`, because the keyboards sit in a
  sideways-scrolling area. The two keyboards, the hum pads and the TAP pad play on
  `pointerdown` and never wait for a click, so `noTapZoom()` cancels the end of
  the touch there; buttons beside them still get their clicks.

## Saved data

- `lark:prefs:v1`: the mic check, `{v:1, knobs, closeMic, tune}`.
- `lark:studio:v1`: the Studio, `{v:3, cur, beats:[…], pads:[{id, name, root, len}|null ×4], kbd, tab}`.
  A beat is `{id, name, tempo, swing, scale:5|7|12, parts:[part ≤24], order:[part ids ≤80], edit, synth:{shape, tone, ring, vol}, mutes, updated}`;
  a part is `{id, name, drums:{kick:[16 × 0/1]…}, pads:[4 × 16], melody:[16 × [midi notes]]}`.
  **v3 (9 Dec 2026) started afresh:** Studio data v1 and v2 (no songs) is not
  migrated but set aside on load, and pad sounds no pad uses are cleared from
  IndexedDB; Lark had hardly been played, and Mario chose a fresh start.
- `lark:learn:v1`: Learn's progress (above).
- `lark:gear:v1`: Gear, `{v:1, show, stage, unwrapped:{stage:time}, m:{missionId:{done, heard, gold, tries}}, kit:{drum:[8 band dB]}, ship, fw, songs:[{id, name, cover, secs, at}], last:{adv, mi}, bring:{beat}, bandBpm}`.
  `stage` (1-3) is how many instruments are unwrapped; data without it starts at 1.
  Recorded songs are in IndexedDB `lark-gear`, store `songs`, `{id, sr, data:Int16Array}`.
  Everything read back is clamped into a playable beat.
- IndexedDB `lark-studio`, store `samples`: each pad's sound as `{id, sr, data: Float32Array}`
  (localStorage is too small for sound). `navigator.storage.persist()` is asked for
  after the first pad.

Newer data than the build understands is read, never written over.

## What comes next

Gear: whatever Christmas Day shows. Real takes (Send this take) become test
recordings, and the thresholds are tuned from them: the hit gate and rise, the
fingerprint distance, the hat-under-a-kick margin, the tempo range.

Studio: parts of other lengths, instruments that change between parts, more drum kits, per-step volume, punch-in
effects. Learn: whatever the first weeks of play on the iPad show: claps in a
real room, how hums are split for a child's voice, how fast the tracks move.
