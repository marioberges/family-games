# Lark's Gear tab — plan

Planned 14 Dec 2026 with Mario. Design doc (Claude doc): "Lark Gear tab — development plan",
<https://claude.ai/artifact/JQyrtHV4CH9pWvqyiHSJPe>. This note is the repo's copy of the decisions and the
build order; the doc has the reasoning and the risk table.

Gear is a third tab in Lark (Studio · Learn · Gear). It coaches the 8-year-old and a grown-up
through real instruments: a Teenage Engineering **PO-12 Rhythm**, an **M-VAVE FM-1** and an
**Arturia MiniLab 3**. Lark shows what to play, the child plays it on the gear, and Lark listens
through the iPad's microphone to check it. Safari on the iPad has no Web MIDI, so no cable can
bring notes into Lark: listening is the only way in.

**Status (14 Dec 2026):** phase 0 merged (PR #28). Phases 1-3 built the same day on branch
`lark-gear` (the tab and missions; Lark's ear; band, recording, writing it down), 374 checks
pass, and every listening path was run end to end through Chrome's fake microphone. Not yet
tried on the iPad or with the real gear. What it does in detail: Lark's README, "Gear".

**Prizes (16 Dec 2026, Mario):** the instruments arrive one at a time as prizes. Christmas Day
brings only the PO-12; the FM-1 and then the MiniLab 3 are wrapped presents on the map, earned by a
sticker for every adventure of the stage before (Done counts) and unwrapped by a grown-up. Merged
18 Dec 2026 (#29, #30).

**18 Dec 2026, Mario, after trying it:** (1) the FM-1 has no piano keys but rubber pill buttons
laid out like them, so draw what the child will see; the PO-12 drawing checked the same way (it was
missing sound, pattern, bpm, funct, FX, play and write, all named in Meet the PO-12). (2) After the
last present, point at the next one: the computer, with GarageBand. Shown, not unwrappable; its
adventures (GarageBand, the MiniLab into the Mac, recording the PO-12 and FM-1 track by track) are
a later update, and become the fourth present. Branch `lark-gear-fm1-computer`.

**19 Dec 2026, Mario:** a pair of PreSonus Eris 3.5 speakers are gifts too. Second present, after the
PO-12 (which has its own small speaker); if it is too quiet on the day, Mic check's "Unwrap the next
present now" brings the speakers out at once. Order: PO-12, speakers, FM-1, MiniLab 3, then the
computer. Saved progress is renumbered (`v:2`). Branch `lark-gear-speakers`, on top of
`lark-gear-fm1-computer`.

**19 Dec 2026, Mario:** a printed booklet with each present, so the child isn't tied to the iPad.
Built in Lark from the same missions and drawings (Mic check → Booklet 1-4, a print view over
Lark); the Grown-ups page became a list of sections (`GROWN`) that both the page and the booklets
use. Branch `lark-gear-booklets`, on top of `lark-gear-speakers`.

It grows out of "The Little Groove Lab", a static guide Mario made with another agent
(handoff of 29 Nov 2026). That guide has the curriculum and the safety rules, but nothing in it plays
or checks: its 16-step grid is a picture.

## Decided (14 Dec 2026)

- Lives **inside Lark** (home-screen apps don't share storage, and Gear uses Lark's ear, drums,
  songbook and beats). Saved data: `lark:gear:v1` `{v:1, …}`.
- Lark **listens**, and a **Done** button is always there for when it can't hear.
- A **grown-up is always there**: "Grown-up:" lines sit beside the kid's steps, not behind a lock.
- **Its own map** of adventures, built from Learn's tunes and rhythms. The child has played Learn
  and reads short steps alone, but hasn't used the gear before.
- **The MiniLab 3 plays the FM-1** over 5-pin MIDI into the FM-1's 3.5 mm MIDI in (TRS **Type A**).
  Lark hears the FM-1.
- **Whole journey in the first build.** The gear is first played on **Christmas Day 2026**, and
  nothing can be tested on it before then. Everything is merged by **23 Dec**, and fixes come on the fly.
- Claude **may merge each PR once its tests pass** (Mario, 14 Dec 2026).
- The tab stays **hidden until 25 Dec** (the iPad's own clock), or until a grown-up switch in Mic check turns it on.
- The Fast Track Pro is left out until it has been tested on the Mac. The FM-1's firmware is unknown, so no step
  depends on firmware-specific menus.

## The adventures

| # | Adventure | Gear | Child | Lark |
|---|---|---|---|---|
| 1 | Meet the PO-12 | PO-12 | sounds 1–16; Hip hop / Disco / Techno (80/120/140 bpm); teach Lark the drums | learns each drum's sound in this room |
| 2 | Robot Beat | PO-12 | builds beats from 4×4 cards, from Learn's rhythm stops; FX | hears the loop; rhythm wins, right drums gold |
| 3 | Meet the FM-1 | FM-1 | volume, sounds, keys, octave; a sound Lark hears clearly; one note into a Studio pad | checks the note; records the pad |
| 4 | Space Melody | FM-1 | tunes already won in Learn, then Rocket (C–E–G–E) | shape in any key wins, exact keys gold |
| 5 | Big Keys | MiniLab 3 + FM-1 | same tunes on bigger keys; unplug MIDI: the MiniLab is silent alone | same ear |
| 6 | Two-Person Space Band | PO-12 + FM-1 | Intro, Space, Twist, End; swap jobs | conductor: counts bars from the PO-12 |
| 7 | Record & Name | all | up to 60 s, a name, a cover | keeps it on a shelf; shares a WAV |
| 8 | Bring it into Lark | PO-12, FM-1 | a PO-12 beat and FM-1 tune become a Studio song | writes a Studio part and the melody lane |

Studio gains **Build it on the PO-12**: any part as PO-12 cards, one per sound. Lark's rows go to PO-12
sounds kick 1, snare 2, hat 3, open hat 4, clap 9, tom 11 (sound list from the
[official guide](https://teenage.engineering/guides/po-12/en): 1 bass drum, 2 snare, 3 closed hi-hat,
4 open hi-hat, 9 hand clap, 11 low tom). The PO-12's buttons are sound, pattern, bpm, FX, write, play,
funct; funct + pattern clears the active pattern, and write + pattern + a key copies it.

## How Lark listens

- **PO-12 loop:** drum hits (sharp rises in loudness), then every tempo from 72 to 150 bpm and every
  starting point, scored over whole loops, since the child can press play anywhere. The range keeps
  out double- and half-speed readings; the PO-12's 80, 120 and 140 are inside it.
- **Which drum:** "Teach Lark your drums", where each sound is played four times and kept as a
  fingerprint (loudness in about 8 bands over the first 50 ms). Later hits go to the nearest fingerprint.
  This is learned on the day, in the room, through this iPad's mic.
- **FM-1 tunes:** Learn's pitch ear and matcher, unchanged.
- **Lark stays silent while it listens.** Melodies get a four-click count-in.
- **Send this take** (grown-up): the raw recording as a WAV through the share sheet, to become test files.
- Before Christmas the ear is tested on made-up recordings: Lark's drums and a two-operator FM voice
  through a small-speaker filter with room noise, at 80/120/140 bpm, started mid-pattern, through
  Chrome's fake microphone.

## Build order

| Phase | Dates (2026) | What | Done when |
|---|---|---|---|
| 0 | 14–15 Dec | this note; double-tap zoom fix on Lark's keyboards, hum pads and TAP pad | merged, suite green |
| 1 · PR A | 15–17 Dec | tab (hidden until 25 Dec), map, sticker wall, SVG drawings of the gear, PO-12 cards, all kid/grown-up steps with Done, Grown-ups page | every adventure finishable with Done alone at iPad and phone sizes |
| 2 · PR B | 16–19 Dec | loop listener, teach-your-drums, FM-1 sound check, Send this take, fixtures | right pattern found from any start at 80/120/140; a wrong one never wins |
| 3 · PR C | 18–21 Dec | conductor, Record & Name (IndexedDB `lark-studio`), PO-12 beat → Studio part, FM-1 tune → melody lane | a band take becomes a playing Studio song; Undo covers it |
| 4 | 21–23 Dec | full suite, screenshots at five sizes and after rotating, offline check, `sw.js` bump, README, Christmas-morning card | all on main by 23 Dec |
| 5 | 25 Dec | first play; Teach Lark your drums; 3–5 takes sent back | — |
| 6 | from 26 Dec | real takes become fixtures; tune thresholds | — |

Each phase is its own PR against **main**: check the base says "into main" before merging (Lark #10, Romp #13/#14).

## Later

- Lark clocks the PO-12: Pocket Operator sync is audio clicks, so it can come from the iPad's headphone
  output with the PO-12 in a sync mode. Grown-up only, needs a cable, measure first.
- MiniLab into Lark on the Mac (Chrome and Edge have Web MIDI; Safari doesn't).
- The Fast Track Pro, after a test in Audio MIDI Setup.
- FM-1 firmware adventures (fm1-dock's emulator first), grown-up only, after a backup and a model check.
