# Lark — beats and tunes (PWA)

A static, installable web app. No build step, no dependencies, no server code.

```
index.html               the whole app: studio, pitch detector, note splitter, matcher, UI
sw.js                    service worker (offline)
manifest.webmanifest     install metadata
icons/                   192, 512, maskable, apple-touch, 28 launch screens
```

## Studio (added 1 Dec 2026)

Pure play: no lessons, no scores, no prompts. Teaching will live in Learn.
One screen, top to bottom:

- **Transport**: Play/Stop, tempo (60–180), swing, Undo, My beats, the beat's name.
- **Drums**: a 16-step grid, six synthesized sounds (kick, snare, clap, hat,
  open hat, tom), plus a row for each filled hum pad. Tap a row's name to mute it.
- **Melody**: a 16-step lane on a major pentatonic scale over two octaves
  (as in Chrome Music Lab's Song Maker: no wrong cells), played by the synth.
  **Hum a melody** listens, splits the hum into notes with the mic check's
  splitter, and writes them in: timing from the gaps between notes, or from the
  beat itself if it is playing (hum along; the old melody is silenced while
  listening); the key shift is the one where the hum lands closest to lane
  notes, so a pentatonic tune keeps its exact shape.
- **Synth**: Soft (triangle), Bright (two detuned saws), Buzzy (squares an
  octave apart), through a low-pass filter; Tone, Ring (release), Volume.
- **Hum pads**: four pads recorded from the mic (up to 2 s, trimmed to the
  sound, faded, normalized). A hummed pad is named for its note ("Hum E4"); a
  clap has none. Each filled pad is a drum row and a keyboard instrument, pitched
  from its own note.
- **Keyboard**: C4–B5, multi-touch, slides between keys; the lane's notes are
  marked with their colours. **Play into the melody** writes what you play into
  the lane (snapped to the nearest lane note) and pad taps into the drums.
- **My beats**: every beat is kept automatically; New beat; five starter beats
  (boom bap, four on the floor, rock, dembow, slow and sleepy: common drum
  patterns, original melodies) so nobody starts from an empty grid; open;
  delete (asks once more). An untouched new beat isn't kept.
- **Share**: **Make a sound file** renders the beat four times through with an
  OfflineAudioContext, using the same code that plays it live, into a 16-bit
  WAV; **Share it** (Web Share with files) or **Download**.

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

## Saved data

- `lark:prefs:v1`: the mic check, `{v:1, knobs, closeMic, tune}`.
- `lark:studio:v1`: the Studio, `{v:1, cur, beats:[…], pads:[{id, name, root, len}|null ×4], kbd, tab}`.
  A beat is `{id, name, tempo, swing, drums:{kick:[16 × 0/1]…}, pads:[4 × 16], melody:[16 × [lane rows]], synth:{shape, tone, ring, vol}, mutes, updated}`.
  Everything read back is clamped into a playable beat.
- IndexedDB `lark-studio`, store `samples`: each pad's sound as `{id, sr, data: Float32Array}`
  (localStorage is too small for sound). `navigator.storage.persist()` is asked for
  after the first pad.

Newer data than the build understands is read, never written over.

## What comes next

Studio: two-bar or chained patterns, more drum kits, per-step volume, punch-in
effects. Learn, once the mic check is proven on the iPad: tunes to memorize
(Kodály order: sol–mi, then la, then do–re–mi, pentatonic), a songbook of tunes
won, spaced repetition, and **pass the iPad**: players take turns humming the
same tune and the scores are shown together at the end.
