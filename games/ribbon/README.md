# Sunday Ribbons — plan your week (PWA)

A static, installable web app. No build step, no dependencies, no server code.

```
index.html               the whole app: the week, the stretches, the timer, the log, settings
sw.js                    service worker (offline from the first launch)
manifest.webmanifest     install metadata
icons/                   192, 512, maskable, apple-touch, 28 launch screens
```

## What it is for

Sunday Ribbons is for a teen athlete who swims and plays basketball. The goal:
sit down once a week, on Sunday, review and plan the week ahead, then let it run,
changing things during the week only when something changes. Stretching and
recovery fit around practices, school and homework; runs and workouts go in free
time; and over time it shows strength and speed growing. It is not a learning
game. Design doc: "Ribbon — design doc" (Claude doc).

It was called Ribbon until 19 Dec 2026. The folder, the URL and the saved-data
key keep that name, so installed copies and their data carry on.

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

## Rounds 2–4, and custom workouts (this build)

Built together, to be reviewed together.

**The week.** A Week tab, Monday to Sunday, with arrows to other weeks. On a
Sunday, Today offers to plan next week. A practice can be changed or skipped for
one week without touching the usual week. Meets and games go on their day; a
game carries one thing to work on, shown on game day and asked about in the log.
Any day can be a recovery day (the Easy recovery routine: 10 minutes of easy
movement, 5 of massage, gentle stretches), and the week offers one when there's
none. Homework time is a setting (how much, Ribbon picks / after practice / a set
time, school days, when school ends) and gets a block in free time.

**Workouts.** Three starters (Core strength, Legs and hips, Easy recovery), each
copyable and changeable, and a builder for your own: exercises from the starter
list or new ones of your own, sets, reps or seconds, strength or easy, and the goals
it works toward. A workout runs like a stretch: timed exercises count down, a set
of reps waits for Done, 30 seconds' rest between, and it can be logged after.

**Suggestions and tips.** Each week Ribbon suggests up to N workouts (a setting,
default 2) in free time; the player keeps, moves or drops each. Hard ones stay off
recovery days, competition days and the day before, and days next to another
strength day (activities have a Strength day switch); easy ones can go anywhere,
recovery days included. Ribbon never blocks a plan. Instead it shows sourced tips
where they apply: strength two days in a row, more than 3 strength days, no day
off all week, a hard workout on a recovery day, the day before competing, sleep
on recovery days, and why only easy workouts were suggested in a full week.

**Progress.** Swim goal times (event, goal, every time with its date, best and how
far to go; meets coming up are flagged). Strength tests (three starters or your
own, every 2–4 weeks, results drawn as a line, due ones on Today). A bow for each
stretch, recovery day and workout kept this month. Effort over the last 12 logs.
Workouts done toward each goal.

**Round 4.** "Add this week to Calendar" makes an .ics file (local times, an
alert 10 minutes before each of Ribbon's sessions) to share into Calendar. Each
activity keeps an editable list of exercises (the coach's dry land, say), and the
log can tick which ones were done. Your own stretches join the sets you pick.

**Keeping it safe.** The app asks iPadOS to keep its data (`navigator.storage.persist`),
and Settings can save a backup file and restore one.

Every new tip, starter exercise and test is sourced in `notes/ribbon-sources.md`.

## School by the week, homework by the night, runs (after trying Rounds 2–4)

**School.** A school block in the day (a setting: show it, start, end, school
days). For a break, "No school this week" on the Week tab switches it off for
that week only; tapping school on a day changes that day's times or takes the day
off. Homework follows school: no school, no homework, unless it's put in.

**Homework, night by night.** Tapping homework on any day moves it, shortens it or
skips it for that night only. + Add can put homework on any day, weekends too.

**Light week.** A switch on the Week tab: one run fewer and only easy workouts.

**Runs.** Turned on in Settings, with a mile time and 1 to 3 runs a week. The
app sets each run: it starts at 1.5 miles a run, grows by no more than 10% a
week over the most run in either of the last two weeks, and stops at 6 miles a
week. A busy week (over 20% more training than the last four weeks' average)
has one run fewer. Runs stay off recovery days, competition days and the day
before, and never land on two days in a row. Easy runs aim at a talking pace
worked out from the mile time; after 2 weeks of running a timed mile comes about
every 4 weeks, and after 4 weeks one faster run a week. Runs are suggested on the
Week tab like workouts; any run's day, time, distance and aim can be changed, and
the log takes the real distance and time (from a watch, say). Progress shows the
mile over time and the miles each week. Sources and the rules not from a source
are in `notes/ribbon-sources.md`.

## Saved data

`localStorage["ribbon:state:v1"]`, data version 3 (older data migrates on first read):

```
acts       [{id, name, kind, strength, exercises:[name]}]    kind: upper | legs | whole
week       {mon: [{id, act, start, end}], ...}               the usual week, "HH:MM"
prefs      {morningWeekday, morningWeekend, sound, hwMin, hwWhen, hwAt, schoolOn, schoolStart, schoolEnd, schoolDays, extraPerWeek, lastBackup}
days       {"YYYY-MM-DD": {done: {key: iso}, logs: {id: {name, start, end, feel, feelNote, hardest, how, effort, at, did?, one?, oneHow?,
                                                          miles?, secs?, run?}}}}        a run's log: miles, seconds, easy|steady|mile
dates      {"YYYY-MM-DD": {skip:[entryId], moved:{entryId:{start,end}}, extras:[{id, type: practice|meet|game, act, name, start, end, one}],
                           planned:[{id, wid, at} | {id, wid:"run", kind:"run", at, miles, lo, hi, style}], dropped:[suggestionKey],
                           recovery, light, school: null | {off} | {start, end}, hw: null | {off} | {at, min}}}
                           light is kept on the week's Monday
run        {on, perWeek, mile: "M:SS", startMiles, start}
workouts   [{id, name, light, goals:[goalId], items:[{ex, sets, reps, secs}], stretch:[stretchId]}]
exercises  [{id, name, how, mode: reps|secs, sides}]          the player's own
stretches  [{id, name, how, hold, sides, after:[kind|"morning"]}]   the player's own
goals      {swim:[{id, event, goal, times:[{d, t}]}], tests:[{id, name, unit, every, from, results:[{d, v}]}]}
seq        the last id handed out
```

A log keeps the session's name and times as they were, so changing the week
later doesn't rewrite the history. A build that meets newer data runs read-only.
