# Lark's Studio at the table — idea

Status: **an idea, nothing built.** Raised by Mario on 9 Dec 2026 as the third
candidate for the game server, after dominoes and Squiggle's table mode. It
follows "Modes, not copies" in `notes/game-server-plan.md`: a table mode for
Lark's Studio that reuses Studio's own code, not a second beat game.

## What it is

One beat made together. The TV plays it; every phone or iPad in the room adds
to it.

- **The host runs the song:** tempo, swing, which section the room is working
  on, and when to play the whole thing.
- **Everyone else plays instruments:** each player adds an instrument (or a
  few) and edits their own parts on the shared track.
- **Sections, then a song.** Instead of one repeating 16-step loop, a song is
  a list of sections (intro, verse, chorus…). The host picks a section, the
  room fills it in, then moves on; at the end the TV plays the sections in
  order.
- **Two ways to play while it runs:**
  - *Play along*: tap or hum live over the beat; nothing is written down.
  - *Record*: what a player plays is written into the song, on their
    instrument's lane, as notes on the beat grid.

## Two things it tests

1. **Song sections in Studio itself.** Chained patterns are already on
   Lark's list of what comes next ("two-bar or chained patterns", Lark's
   README). Built in Studio's shared code, the solo game gets sections too,
   with no table at all. This can be built and tried on the iPad before
   anything touches the server.
2. **Timing across devices.** Recording from several phones onto one song
   needs every device to agree where the beat is.

## Keeping time across devices

Mario's idea (9 Dec 2026): when a session starts, the TV plays a timing
signal; each device listens for it with its microphone, works out where the
beat is, and starts its own timer in step. From then on a device sends only
*where its notes fall on its own beat* (bar, step, a fraction of a step), and
the TV places them on its own timeline. Devices never need to know their delay
to the TV.

That last part is the right shape: notes travel as beat positions, never as
clock times. On how to establish the shared beat, the acoustic idea has one
real advantage and a couple of practical problems.

- **Its advantage: it measures what people hear.** A TV's audio over HDMI is
  often delayed by its own processing, by tens of milliseconds and sometimes
  much more, and nothing on the network can see that delay. A player taps to
  the sound coming out of the TV, so a measurement taken by ear (by
  microphone) is what tells the phone where the beat really is.
- **Inaudible is unreliable.** Phone microphones and TV speakers often roll
  off near the top of human hearing, and TVs filter and process what they
  play. An audible signal is far more dependable, and here it can be musical:
  **a count-in** (four clicks before the music starts), which players expect
  anyway.
- **The microphone needs permission** on every device. Lark already asks for
  it, so this costs nothing new in Lark, but it would for other games.

A combination that should be robust (to be tested, not yet tried):

1. **Network clock sync, all the time.** Over the connection each device
   already has, it trades a few timestamped messages with the server and
   keeps the fastest round trips, the method network time uses. That keeps
   every device's clock aligned to within a few milliseconds on home Wi-Fi,
   needs no microphone, and keeps working if someone walks away from the TV.
2. **An acoustic check at the count-in.** The TV plays the count-in at a
   known moment on the shared clock. Each device that hears it measures how
   late the clicks arrived, which is the TV's own audio delay plus the
   distance through the air (about 3 ms per metre). It adds that to its idea
   of where the beat is. Lark already finds the onsets of claps in 5 ms
   frames; the same code finds clicks.
3. **Snap recorded notes to the grid.** At 120 beats a minute a 16th note is
   125 ms long, so the small errors left over vanish when a note is snapped
   to its step, as Studio already does when you tap a key while the beat
   plays (`nearestStep` in Lark). Expressive timing off the grid can come
   later, once real measurements show how close the devices really are.

What the measurement includes that the player doesn't hear: the phone's own
microphone delay, a few to a few tens of milliseconds. Snapping absorbs it.
If unsnapped timing is ever wanted, a "tap along to calibrate" step fixes the
rest, much as Lark's Learn already forgives a steady lateness when judging
claps.

**Play-along sounds come from the player's own device,** instantly. Sending
them to the TV first would add the network's delay, which is easy to hear on
drums. In record mode the TV plays the written notes on the next loop, as part
of the song.

## How it fits the plan

- **Ownership instead of conflicts.** Each player owns their instrument's
  lanes and the host owns tempo, swing and sections, so two people never edit
  the same step. The server holds the song and applies small edits; the TV
  plays it.
- **Lark's beat format already stores MIDI notes** (Studio's beat data v2), so
  a song of sections is a list of beats plus an order, and recorded notes
  drop straight in. Saving a table song into a player's own Studio is the
  same data.
- **The server's part.** This needs more than Squiggle's "submit privately,
  reveal together": a shared document that several seats edit live. It is a
  second generic room type, still not a server module per game.
- **Order** (Mario, 9 Dec 2026): **song mode in solo Studio comes first, as
  its own PR**, with no server involved: sections and a song built from them
  in Lark's Studio on the iPad. It helps the solo game now and settles the
  song format before anyone shares it. The table version comes after
  Squiggle's table mode.

## To measure before designing further

- Network clock agreement between the TV's browser (the Pi) and two phones on
  home Wi-Fi.
- The TV's audio delay over HDMI, with the count-in heard by a phone across
  the room.
- Whether a phone's microphone hears the count-in reliably over the music and
  room noise, and at what volume.
