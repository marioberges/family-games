# Ribbon — stretch, recover, keep track (PWA)

A static, installable web app. No build step, no dependencies, no server code.

```
index.html               the whole app: the week, the stretches, the timer, the log, settings
sw.js                    service worker (offline from the first launch)
manifest.webmanifest     install metadata
icons/                   192, 512, maskable, apple-touch, 28 launch screens
```

## What it is for

Ribbon is for a teen athlete who swims and plays basketball: stretching and
recovery that actually happen, fitted around practices, and over time a way to
see strength growing. It is not a learning game. Design doc: "Ribbon — design
doc" (Claude doc).

It is built in rounds. Each round is a small working app, tried on the iPad
before the next one starts.

## Round 1 (this build)

**The usual week.** It starts empty. The player puts in each practice once
(activity, start and end) in Settings, and Today invites that on first launch.
Real times stay in the iPad's own storage, never in this repo.

**Today.** That day's practices, a stretch after each run of practices, and a
morning stretch on a morning with nothing before noon. Arrows step to other
days. Practices within an hour of each other share one stretch, 15 minutes after
the last one ends, so basketball then swim gets one stretch for legs and upper
body together.

**A stretch session.** One hold at a time, 30 seconds, each side in turn, with a
ring that counts down, a soft beep when a hold ends and 5 seconds to switch.
Start runs it to the end without touching the iPad; Pause, Skip and Stop are
there. The screen stays awake where iPadOS allows it. "I did it" marks a stretch
done without the timer.

**The log, after a practice.** How it felt (Strong, Good, Okay, Tired, Sore,
and a note), the hardest part, how you think you did, and effort as a percent.
The last six sessions show beside it.

**Settings.** Everything about the week can change, so the app outlives a
season: the activities (rename, add a sport, remove one), which stretches follow
each (upper body, legs and hips, or whole body), the usual times for every day,
the morning stretch times, and the beep.

## The stretches

Every stretch and every rule about holding it is from
`notes/ribbon-sources.md`, and the test suite fails if a stretch's source isn't
listed there. Static stretches after practice, on warm muscles, 30 seconds a
hold, never to pain. For swimming: chest, back and neck, and nothing that pulls
on the shoulder joint itself (the arm across the chest, the elbow overhead),
following a physical therapist's review for swimmers.

## Saved data

`localStorage["ribbon:state:v1"]`, versioned from the start (`v: 1`):

```
acts   [{id, name, kind}]           kind: upper | legs | whole
week   {mon: [{id, act, start, end}], ...}   "HH:MM", 24-hour
prefs  {morningWeekday, morningWeekend, sound}
days   {"YYYY-MM-DD": {done: {stretchKey: iso}, logs: {entryId: {name, start, end, feel, feelNote, hardest, how, effort, at}}}}
seq    the last id handed out
```

A log keeps the practice's name and times as they were, so changing the week
later doesn't rewrite the history. A build that meets newer data runs read-only.

## Later rounds

2. The week: a Sunday plan, one week's changes, meets and games, homework time,
   recovery days that count, lighter days before a meet or game.
3. Progress: goal times, strength tests, a bow for each session kept, effort
   over time, one thing to work on before a game.
4. Calendar and lists: an .ics export of the week, editable exercise lists.
