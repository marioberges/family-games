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

## Routines, buffers, water, fuel and groceries (20 Dec 2026)

Feedback after trying the school, homework and runs build. The rule behind all
of it: a clean slate where nothing is locked in. Every starter (workouts,
checklists, recipes) can be changed or removed and brought back.

- **Usual routines.** Reusable day checklists (starters: practice day, swim meet
  day, game day, workout day, rest day), edited in Settings. Today offers them as
  buttons, the one that fits the day first; the Week shows each day's checklist,
  and "Fill in checklists" picks one for every day by what's on it.
- **Getting ready and driving.** Each activity blocks off time before and after
  (20 minutes by default, a setting per activity; one more for runs and workouts).
  Nothing lands in it: homework, suggestions, runs. The stretch after practice
  comes after the drive home. Today and the Week show when to get ready and when
  she's home; the glance adds up the week's driving.
- **Water.** A daily tracker on Today (+8, +16, a bottle; the goal and bottle
  size are settings, 90 oz to start), with when to drink before the next
  practice; seven days on Progress. The Calendar file carries water alerts: two
  hours before a practice, at getting-ready time, and after practice.
- **Fuel.** A tab of starter athlete recipes (smoothies, overnight oats, before
  and after practice, lean-protein dinners; no salads or lettuce, no powders, no
  calorie counts), editable, with her own added. A recipe goes onto a day as a
  meal (Today shows the day's meals, with timing around practice) and its
  ingredients onto the grocery list.
- **Groceries.** A list with checkboxes, her own items, Reset (untick
  everything, keep the list) and Clear.
- **Runs by hand.** + Add → Run on any day, filled in with the week's plan;
  taking a run off locks nothing out; skipped suggestions can be shown again.
- **Tip reactions.** "Helpful, I'll use it" saves a tip to Progress; "Not
  helpful" hides it (Settings shows them again).
- **A week that fits.** Runs are placed first, then workouts. One extra a day,
  none on a day with more than 2 hours of practice or on a recovery day, and one
  day a week kept free. A day off school starts at the weekend morning time. The
  Week shows the Sunday sit-down as five steps, ticked as they're done, and a mile
  goal sits next to the runs.

Sources for the fuel and water advice are in `notes/ribbon-sources.md`.

## Sunday reset, habits, meet results and quicker logging (24 Dec 2026)

Feedback after trying the routines, fuel and groceries build. Everything she
asked for that is personal (her chores, her habits, her ride home, opponents)
is entered on the device; the repository ships plain starters and settings.

- **Sunday reset** on the Week tab while planning: a once-a-week checklist (an
  editable list in Settings), this week's goals and long-term goals. The plan
  steps add "Sunday reset" and "Backup saved".
- **Ride home after school** (a setting) is blocked off, and **study hall** (a
  setting: times and days) takes homework first; only the rest goes after school.
- **Meets and games** say who they're against, and can have their own travel time.
- **Skipped or no practice**: taking a practice off asks which; skipped ones count
  as missed on Progress ("Practices this month"), no-practice days don't. Tapping
  the day's note puts it back. Extra practices work the same way.
- **The day before a game or meet**: heavy workouts are held back and a 15-minute
  Morning warmup is suggested that morning.
- **Meet results** are their own log on Progress, meet by meet; the goal table
  shows each event's goal and best meet time. Old goal-table times moved over.
- **Lunch** in Fuel: School lunch (nothing for the grocery list) or a home lunch
  recipe; three starter lunches. A week meal planner on the Fuel tab, with "Copy
  the day before", and "Copy yesterday's meals" on Today.
- **Daily habits** beside the sport checklist on Today (editable; seven days on
  Progress), and a **daily affirmation** at the top (her own can replace them).
- **Workouts**: the "Gentle stretches 0" card text is fixed; each workout has its
  own rest between sets, holds have 30/45/60-second picks, "+ 15 s" during a
  workout, and a quick timer on the Workouts tab. Logging is mood and effort with
  Save right there; notes fold away.
- **Backups**: a nudge on Today when there's no backup from the last 7 days.

## Saved data

`localStorage["ribbon:state:v1"]`, data version 5 (older data migrates on first read):

```
acts       [{id, name, kind, strength, exercises:[name], buf}]    kind: upper | legs | whole; buf: minutes to get ready and drive, each way
week       {mon: [{id, act, start, end}], ...}               the usual week, "HH:MM"
prefs      {morningWeekday, morningWeekend, sound, hwMin, hwWhen, hwAt, schoolOn, schoolStart, schoolEnd, schoolDays, extraPerWeek, lastBackup,
            planOn, planAt, bufExtra, waterGoal, bottle, waterOn, schoolTravel, study:{on, start, end, days}, affirmOn}
days       {"YYYY-MM-DD": {done: {key: iso}, logs: {id: {name, start, end, feel, feelNote, hardest, how, effort, at, did?, one?, oneHow?,
                                                          miles?, secs?, run?}}, water?: oz, checks?: {itemId: iso}, habits?: {habitId: iso}}}
dates      {"YYYY-MM-DD": {skip:[entryId], skipWhy:{entryId: skipped|none}, moved:{entryId:{start,end}},
                           extras:[{id, type: practice|meet|game, act, name, start, end, one, vs?, travel?, skip?: skipped|none}],
                           planned:[{id, wid, at} | {id, wid:"run", kind:"run", at, miles, lo, hi, style}], dropped:[suggestionKey],
                           recovery, light, school: null | {off} | {start, end}, hw: null | {off} | {at, min},
                           routine: routineId, meals:[{id, rid, slot}], ok, sent, reset:{itemId: iso}, goals:[{id, text, done}]}}
                           light, ok, sent, reset and goals (this week's) are kept on the week's Monday
run        {on, perWeek, mile: "M:SS", startMiles, start, goal: "M:SS"}
routines   [{id, name, for: practice|meet|game|workout|rest|any, items:[{id, text}]}]
recipes    [{id, name, cat, mins, serves, ing:[line], steps:[line], note, starter}]
groceries  [{id, text, done}]
tips       {saved:{tipKey: iso}, hidden:{tipKey: iso}}
hiddenStarters [workoutId]
meetTimes  [{id, d, meet, event, time}]                    meet results, apart from goals.swim (whose times[] is now empty)
habits     [{id, text}]    reset [{id, text}]    goalsLong [{id, text, done}]    affirmations [line]
workouts[].rest            seconds of rest between sets (30 by default)
workouts   [{id, name, light, goals:[goalId], items:[{ex, sets, reps, secs}], stretch:[stretchId]}]
exercises  [{id, name, how, mode: reps|secs, sides}]          the player's own
stretches  [{id, name, how, hold, sides, after:[kind|"morning"]}]   the player's own
goals      {swim:[{id, event, goal, times:[{d, t}]}], tests:[{id, name, unit, every, from, results:[{d, v}]}]}
seq        the last id handed out
```

A log keeps the session's name and times as they were, so changing the week
later doesn't rewrite the history. A build that meets newer data runs read-only.
