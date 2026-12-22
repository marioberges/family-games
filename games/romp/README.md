# Romp — doodles that come alive (PWA)

A static, installable web app. No build step, no server code, and one library.

```
index.html               the whole game: drawing card, shapes, brains, places
planck.min.js            Planck.js 1.6.0 (Box2D port, MIT) — the physics
sw.js                    service worker (offline; precaches planck.min.js too)
manifest.webmanifest     install metadata
icons/                   192, 512, maskable, apple-touch, 28 launch screens
```

## What it is for

Not a teaching game: a toy for the whole family. Someone draws a little
character on the iPad, taps **Let it go!**, and it drops into a place and
starts moving about. Someone else draws another, and they meet, say hello, and
get in each other's way. The twist is that you see the place first and draw
*for* it, because the shape of a doodle decides how it moves.

## Shape decides movement

A doodle becomes a physics body shaped like its outline (the convex hull, at
most 12 corners — Planck's limit), so most of the behaviour is real physics:

- **Round** doodles roll, and bounce a little.
- **Tall** ones jump high and wobble, because they keep upright less firmly.
- **Long, flat** ones crawl, and lie across a gap like a bridge.
- **Everything else** hops along.
- More ink makes a doodle heavier; bumpy, spindly edges grip better.
- **Filled ink has weight** (added 2 Dec 2026): every filled cell weighs three
  times the outline's own ink per area, so a fill moves the centre of mass. A
  round doodle with its weight well off centre is a **weeble**: it stops
  rolling, rocks round until the heavy side is down, and hops along from there
  (filled at the top, it turns itself over). Any other shape carries itself
  leaning toward its heavy side. Filled evenly, a ball still rolls, just
  heavier. In Squiggle a fill is only colour until it's sent to Romp.

The player never sees a number. They find out by watching.

## The places

| Place | What's there | Who does well |
|---|---|---|
| Ledges | Steps up to a star on a high shelf; a ramp on the left | Tall jumpers climb the steps; rollers have the ramp |
| Gap | Two cliffs with a pit between; a spring in the pit throws you back out | Long doodles bridge it; jumpers leap it |
| Burrow | A hill with a low tunnel under it, 85 units high | Small doodles go through; tall jumpers go over |

While drawing a new doodle for a place, the bottom of the pad shows the
place's tricky bit faintly, at exactly the size it has in the world, with a measuring arrow and a plain label:
"A step is this tall", "The gap is this wide", "The tunnel is this low". A
doodle drawn next to it lands in the world at that same size, so a child can
see whether it will jump the step, bridge the gap, or fit the tunnel. It
isn't shown when the drawing is for a comic (someone, a set, a spot from a
photo), over a photo being traced, or in Squiggle. Switching places brings everyone along: they drop in from the sky.

## Drawing

Apple Pencil first. Its pressure sets the line width. Fingers draw too, for
anyone without the Pencil. Six colours, and **More colours** beside them
(added 2 Dec 2026): a rainbow button that opens a palette of 18 more over the
pad (brights, deeps, skin tones and neutrals). Picking one closes it, and the
button then wears that colour. The new colours are stored after graphite
(index 7 up), so every drawing made before keeps its colours. Then an
**Eraser** that rubs out just the bits of line it passes over (splitting a line
in two through the middle), **Undo** that steps back one whole action at a
time (a line, an eraser swipe, or Start over), and **Start over**. Picking a
colour puts the eraser away. On a smaller screen the tools wrap onto a
second row and the pad shrinks until the whole card fits.

**Fill** (added 2 Dec 2026): tap inside a shape to pour the pen's colour
into it. Lines stop it, and so does a different colour poured earlier, the
way a paint program's bucket works; pouring a new colour over an old one
replaces it, and a tap on a line or in the same colour does nothing. A shape
left open lets the colour spill out round the gap, which is allowed
(spilling is part of the fun); Undo takes a fill back like a stroke, and the
eraser rubs fills out too. A fill is kept as the cells it covered (a 4-unit
grid, run-length by row), in the drawing's list in the order it was made, so
it never changes afterwards (say, if a line round it is rubbed out). Fills
draw under every line, and count toward the sticker and the outline.

**Pencil only** (top right of the card, added 21 Nov 2026) locks the pad to
the Pencil: fingers and resting palms leave no marks. A tap on it, with a
finger or the Pencil, unlocks it so fingers draw again. Rather than guess
which touch is a palm, the player says. The first time a Pencil ever touches
the pad the lock turns on by itself; after that it stays however someone
left it. A finger on a locked pad makes the button give a little shake, so a
child without the Pencil sees why nothing draws. Remembered on the iPad under
`romp:prefs:v1`.

Two more things keep the Pencil from being interrupted (20 Nov 2026):

- **Scribble.** iPadOS Scribble watches every Pencil touch to see whether it
  is handwriting, and while it decides it can swallow the pen's next
  pointerdown: lift the pen, come back quickly, and nothing draws for a
  moment. The pad cancels its touch events (`touchstart`/`touchmove`,
  non-passive), which tells Scribble it isn't a place for handwriting; pointer
  events still arrive. See WebKit bug 217430.
- **Palms.** The Pencil always wins: if a finger or palm got to an unlocked
  pad first and started a line, that line is taken back when the Pencil
  lands. And while the pad is locked, a touch that is down when
  the pen lands, or lands while the pen is down or within half a second of it
  lifting, is treated as a palm: the tap it would make on the card's buttons
  (Not now, a colour, Undo…) is swallowed, and it can't focus the name field.
  Nothing on the card scrolls or zooms, so a resting hand can't start a
  gesture that cancels the pen.
- **No page zoom anywhere.** The same zoom-lock block every game carries:
  `touch-action: manipulation` on every element (no double-tap zoom), Safari's
  gesture events cancelled (no pinch), text fields at 16px or more (no zoom on
  focus). It never cancels a touch the Pencil is part of, so Scribble and the
  pad behave as above.

The finished doodle is cut out as a sticker: the strokes are painted into a
grid, the outside is flood-filled, and whatever the flood can't reach is body
— so a drawn circle becomes a solid ball, and a stick figure stays spindly.

### Tracing a photo

**Photo** on the drawing card brings in a character drawn on paper: take a
picture (or pick one) and it goes under the pad, faint, to draw over with the
usual pens and fills. It is the first step towards Comics (see the design doc
"Romp Comics").

- **Cleaned before it shows.** Paper in a photo is grey and lit unevenly, so
  the paper's brightness is measured block by block across the picture (the
  brightest grey pixels in each, spread into blocks that are all ink, then
  smoothed), and only what is darker or more colourful than the paper around
  it is kept. The paper goes clear. The picture is cut to 1600 pixels on its
  long side first.
- **Zoomed onto the drawing.** The pad fits the box round the ink, so a small
  drawing on a big page fills it. Specks and the photo's edges (shadows, the
  table) don't count towards the box.
- **Moved by hand.** While the photo's bar is up, one finger drags the photo
  and two pinch and twist it, so a drawing done at a slant can be stood up
  straight before it's traced (let go within 3° of straight and it snaps
  straight); nothing draws. *Trace it!* (or picking a colour, the
  eraser or Fill) goes back to drawing; *Photo* again brings the bar back;
  *New photo* and *No photo* do what they say. Tinker hides the photo.
- **Never kept.** Only the lines drawn over it are saved, as an ordinary
  doodle. The photo is dropped when the card closes.
- **Use the drawing.** In place of tracing, the photo's own lines become
  strokes, so the doodle is the child's drawing, wobbles and all, and still
  an ordinary doodle (erase, fill, Tinker, keep in the book). The photo as it
  sits on the pad is read at 500 cells across: the ink is closed up a little,
  specks are dropped, and it is thinned to a one-cell skeleton (Zhang-Suen),
  walked into lines between ends and forks. Each point's width is twice its
  distance to the paper (×0.75), so a line keeps its weight; a blob too small
  to thin is a dot. Lines drawn in a colour take the nearest palette colour,
  pencil takes the pen's. A line that runs off the pad is left out (the
  floor, a neighbour, a panel's border): zoom in on one figure and its
  surroundings mostly drop away. One Undo takes it all back, photo included.
  On the pool comic's figures: 50–200 strokes, 7–15 KB, 30–100 ms.

## Tinker: doodles you design to move

**Tinker** (added 2 Dec 2026) is a mode on the drawing card, entered with the
Tinker button beside "Pencil only" whenever something is drawn. It is never a
step every doodle goes through: plain drawing shows no hinge controls at all.
Any doodle can be tinkered, including one from the book (Change, then Tinker).

- **Hinge dots.** Tap the doodle where a part joins on to pin a hinge; tap a
  dot to take it out. At most four. A dot that works is gold and the parts
  that will swing are tinted; one with nothing to swing is a dashed circle and
  the card says so. **No hinges** takes them all out; Undo covers hinges.
- **Wiggle** shakes the doodle on the pad in a little world of its own, with
  the same gravity and joints it will have in Romp. It runs by itself when a
  working hinge goes in.
- **How a hinge splits a doodle.** A disc round the dot is cut out of the
  doodle's shape; if two or more pieces are left touching it, they become
  parts on a revolute joint at the dot, swinging up to 1.1 rad either way,
  with a little joint friction so limbs come to rest. Each hinge picks the
  smallest disc (26–68 pad units) that parts the most pieces, so one dot at a
  stick figure's hip gives two separate legs, while a dot on a tail cuts
  tight. The cut-out disc is shared out to the nearest piece, with a small
  round core drawn by every part on the joint.
- **The main part** is the one most hinges hold on to (a stick figure's
  middle, not its head), then the biggest. It carries the brain, and stands up
  for everything hanging off it. Parts never bump into each other, each
  takes the weight of its own fills, and it's still one character: any part
  can pick up the star.
- **Muscle hinges.** Tinker's tools are Hinge, Muscle and Springy ink. With
  Muscle picked, a tap pins a muscle (a red dot with a flexed arc), a tap on a
  plain hinge gives it a muscle, and a tap on a muscle takes it out. In Romp
  every hop drives each muscle one way and the next hop the other, and every
  other muscle pulls the opposite way, so two legs take turns and walk;
  between hops they relax. Wiggle flexes them too.
- **Springy ink**, a pen only Tinker has (green, with a dashed white middle):
  each springy line becomes a chain of segments, cut every 72 pad units along
  the line, held to each other and to whatever they touch by soft welds
  (6 Hz, damping 0.35): a spring leg, a wobbly neck, a bouncy tail. A soft
  weld's stiffness comes from the turning inertia of what it joins, so each
  segment gets turning inertia in proportion to the whole character
  (`SPRING_STIFF`); without it a light neck folds under a heavy head. A round
  doodle on a springy leg is still a roller, so it rolls over.
- A doodle with no hinge that works and no springy ink is one body, exactly
  as before.

## Playing with them

Grab a character with a finger and toss it. Tap one and it hops. Characters
wander, rest, follow a friend, and head for the star; touching it earns a star
over their head, and it comes back a few seconds later. Twelve at most; the
oldest leaves to make room. **Clear** asks twice, without a dialog.

**Just a thing** (21 Dec 2026): a toggle on the drawing card, and on a
character's sheet (press and hold it), that turns its brain off. It keeps
its physics, so it rolls, falls, tumbles and can be grabbed and tossed (a
tap bounces it), but it never hops, wanders, rights itself or heads for the
star: a ball, a box, a rock. It's kept with the doodle: on its page in the
book (so it comes out of the book as a thing, and into a comic as one) and
in the world's save. Not on a set's card or in Squiggle.

## Tilt and shake

**Tilt** (added 2 Dec 2026) sits in the top bar on a device with motion to
read. It is off at every launch and on only when the player taps it (it's
for fun, in every place, goals included). That tap is the one iPadOS
needs to ask for motion access; if the iPad says no, it stays off and the
hint says so.

- **Gravity follows the iPad**, eased so it doesn't jitter, at the same
  strength as ever. Within about 5° of upright it's just down; lying flat, the
  last direction stays. The screen's own rotation is taken out, so down stays
  down when the picture turns, and the rotation lock works too.
- **A shake** (13 m/s² beyond gravity) jolts every character the way the iPad
  moved.
- **A lid** goes on the world while tilting, so turning the iPad over doesn't
  pour everyone out of the top.
- Down comes from the orientation angles (beta, gamma), which iOS has reported
  the spec's way since 2014 (WebKit bug 137134). Motion readings are used only
  for shakes; iOS has reported their sign the opposite way from the spec in
  the past, so the sign is checked against the orientation, not assumed.
- The brains work in gravity's frame: standing, looking ahead for walls and
  drops, hopping, heading for the star and keeping upright are all relative
  to down, so a doodle stands on whichever wall is the floor.

## My doodles: the book

The doodles worth keeping live in a book, apart from any one world, so
clearing the world never touches them.

- **Keeping one.** Type a name in the drawing card before **Let it go!**, or
  press and hold a character that's already romping about: its own card opens,
  with a name field and **Keep in my book**.
- **The book.** **My doodles** at the top shows every kept doodle as a sticker
  with its name and every star it has ever collected. Tap one, or **Drop in**,
  and a copy drops into whatever place is open.
- **Changing one.** **Change** opens the drawing card with the doodle already
  drawn, ready to add to, undo, or rename. The book keeps the new version and
  its stars, and the new version drops in. Copies already in the world stay as
  they were drawn. From a character's own card, **Change drawing** does the
  same and the new version takes the old one's place.
- **Send home** takes a character out of the world, not out of the book.
  **Remove from book** asks twice.
- A kept character shows its name for a moment when it arrives, while it is
  held, and while its card is open. Up to 60 doodles.

## Squiggle

A section of Romp behind its own **Squiggle** button at the top, which opens
the gallery with two ways to play: **New squiggle**, where the game hands over
a random squiggle, and **Make one for a friend**, where one player makes it
and another finishes it. Either way the player turns it into whatever they
see in it: a monster, a face, a fish. It lives inside Romp rather than as an
app of its own because home-screen apps on an iPad don't share storage, and so
it can use the same drawing pad.

- **Squiggles.** Two or three hand-wobbly pieces (blob, wave, zigzag, spiral,
  hook, loopy line), each starting on or near the one before, then checked:
  its box covers 22–48% of the page, at least two loose ends, not too
  symmetric (a mirror test), at most three crossings, not long and thin. One
  that fails is rebuilt from the same random stream, so the same seed always
  makes the same squiggle. A fresh one scribbles itself in over 1.4 s.
- **A turn.** The squiggle sits on the pad in graphite and can't be erased,
  undone or wiped; only the player's own lines can. **New squiggle** swaps it
  (asking twice if something's drawn). **I'm done!** keeps it in the gallery,
  named "Squiggle 7" if no name was typed. **My squiggles** leaves the one in
  progress exactly as it is, for later. Fill works here too, and the
  squiggle's own lines hold the colour in.
- **For a friend** (added 21 Nov 2026). One player draws a squiggle in
  graphite (no colours, no More colours), up to 3 lines and 3600 units of ink, about what the
  game's own squiggles use, so it stays a squiggle and not a whole drawing; a
  line just stops when the ink runs out. Their name goes in the name field.
  **Pass it on** covers the pad ("Hand the iPad to the other player") until
  **I'm ready**, then the squiggle scribbles itself in for the other player,
  headed "Ana made you a squiggle." The rest is a normal turn. **Make one for
  a friend** asks twice if a drawing is in progress, since it takes its place.
- **The gallery.** Every finished drawing, newest first, with the squiggle
  traced in gold, and "squiggle by Ana" under a friend's. Tap one for a big
  view with **Before / After**, rename it, or remove it (asks twice). Up to 100.
- **Send to Romp.** The player picks which ones go. **Send to Romp** puts the
  whole drawing, fills and all (squiggle lines in graphite, the seventh colour, which isn't a
  pen) into the doodle book as a new page; **Play with it** drops it into the
  place. Renaming it in the gallery renames its page. If the page is later
  removed from the book, it can be sent again.

## Comics

**Comics** on the top bar makes comics out of doodles from the book: pages of
panels, each panel a scene with a cast, played one panel at a time, full
screen. Design: the "Romp Comics" design doc.

- **A comic** is pages; a new page asks how many panels (1–4, laid out like
  a comic page). Tap a panel to choose it (*▶ Play from here*, *✏️ Change
  this panel*); tap it again to open it.
- **A panel** gets its cast from the book (*+ From my book*) or a new drawing
  (*+ Draw someone*, which keeps it in the book too). Drag someone to move
  them, anywhere, up in the air too: they start there and drop when the
  panel plays. *Flip*
  mirrors the whole doodle (lines, fills, hinges, and which way it leans);
  *↺*/*↻* tilt it 15° at a time, so someone can lean, lie down or stand on
  their head; playing, it stands at that tilt (its self-righting aims there,
  held harder the more it leans, or gravity would pull a lean over); *Smaller*/*Bigger* step
  through seven sizes. Up to six in a panel.
- **Playing.** Each panel is a small Romp world of its own: its bottom is the
  floor, its top and sides are walls, and it is 720 world units tall, so a
  doodle that filled the pad stands nearly half as tall as the panel. The
  cast hop, wobble and say hello like anywhere in Romp, but stay near their
  spots (a brain mood, `home`, with the odd short stroll). Tap for the next
  panel; Back; page buttons to jump; The end, Play again. *Try it* plays one
  panel. Tilt is off.
- **What happens: the script.** Pick someone, then *Walk* (tap where to)
  or *Say* (type the words, up to 80 letters). Each step joins a list beside
  the panel and starts, as PowerPoint does it, *as the panel opens* (the
  first), *after the one before*, *with the one before*, or *on a tap*; ↑
  reorders, ✕ takes a step out, and ✎ changes it in place: a walk gets a new
  spot (tap it on the panel; the step is outlined meanwhile), a bubble gets
  its words back to edit (*Change*; emptied words keep the old ones). Its
  timing and place in the list stay. Walks show as numbered arrows on the floor.
  Playing, a walk hops briskly to its spot (jumping over anyone in the way,
  twice at most) and ends when it arrives or stops getting closer; a bubble
  stays up 1.4 s plus a third of a second a word, its tail following the
  speaker, and a bubble that would cover another moves above it. A tap while
  the script is still going starts the next step (ending any bubble up), or
  finishes the steps already going; once it's all done, a tap turns to the
  next panel. *Shake it up* gives the panel a new seed and plays it.
- **Coming and going** (21 Dec 2026, after Manim's Create and Uncreate).
  *More ▾* (grey, not gold like the steps themselves: it opens a row, and
  reads *More ▴* while open) opens a row of other steps for whoever is picked: *Draw in*,
  *Pop in*, *Rub out*, *Vanish*. Someone whose first coming-or-going step
  brings them in starts offstage (drawn faint in the editor), out of the
  physics. *Draw in* draws their strokes in the order they were drawn (a
  fill counts as a short line), 0.8 to 2.2 s by how much ink there is, and
  only then gives them a body; *Pop in* gives them one at once and grows
  them in with a bounce. *Rub out* takes them out of the physics at once and
  takes the strokes away, last first, in 0.6 of the time; *Vanish* shrinks
  them to nothing in 0.35 s. They always come back where they were first
  put. A step that would bring in someone already there, or take away
  someone already gone, is skipped. A tap that starts the next step first
  finishes any coming or going still under way.
- **Fly** (21 Dec 2026), in *More ▾*: tap where someone flies to,
  anywhere in the panel, air included (a purple dashed arc in the editor;
  ✎ changes where). Playing, gravity is off for them and their brain
  rests while they're steered along an arc that rises 0.3 of the way's
  length (40 to 260 units) above the straight line, at about 750 units a
  second (0.45 to 2 s); each tick sets the speed that reaches the next
  point, capped so a wall in the way can't fling them. At the spot the
  physics takes over with a little of the arc's speed, so a spot in the air
  means a drop from there. A tap mid-flight puts them at the spot.
- **Holding** (21 Dec 2026), in *More ▾*: *🤲 Held by…* with someone
  picked, then a tap on who holds them (never round in a circle; *🤲 Not
  held* undoes it). A gold dotted line joins them in the editor. Playing,
  the held one is welded to the holder where it was put, carried with its
  brain resting; a flight takes it along. *👐 Let go* drops it; *🎯 Throw*
  (tap the spot; an orange arc in the editor; ✎ changes it) lets go and
  sends it on the arc that lands on the spot under gravity, in 0.35 to
  1.4 s. The two don't bump into each other while held, nor after, until
  they've come apart (or 3 s), so letting go never pops them apart.
  Someone who comes in later, or goes away, isn't held; Let go or Throw for
  someone not held is skipped. Taking out a cast member frees whoever it
  held.
- **Camera steps** (21 Dec 2026, after Manim's moving camera frame), in
  *More ▾*: *🔍 Close-up* on whoever is picked frames them with room for
  their bubble (zoomed so they're 1/2.6 of the panel's height, 1.4x to 3x)
  and keeps them framed; *🎥 Follow* keeps them in view at 1.6x or closer
  as they move; *🖼️ Zoom out* shows the whole panel again. The camera eases
  between shots (each step counts as done after 0.7 s, so "after the one
  before" waits for the shot) and never shows past the panel's edges; the
  shot stays until another camera step. A close-up on someone gone is
  skipped; a tap goes straight to the shot. Every panel starts on the whole
  panel.
- **Just a thing, and stock props** (21 Dec 2026). *🪨 Just a thing* in
  *More ▾* turns any cast member's brain off: it keeps its physics (it
  rolls, falls, tumbles, can be held, thrown or flown) but never hops,
  wanders or rights itself, and it can't Walk (Walk is greyed out; a walk
  step already there says "(a thing can't walk)" and is skipped). *+ Prop*
  opens a shelf of stock props (a ball, a box, a drum), drawn by code with a
  pencil's wobble, that come into the panel as things. Props are Romp's,
  not the player's: they live in `STOCK_PROPS` (ids starting `prop:`), never
  in the book; `castPage(id)` finds a cast member's drawing among them first,
  then in the book. A new prop is one more entry there. The selected cast
  member's buttons keep their room when nobody is picked, so the panel never
  changes size when someone is picked (it did on narrower screens, mid-drag).
- **Show me how** (22 Dec 2026): a card on the Comics shelf that starts a
  lesson on a real comic. It makes the guide's comic, "Pip and the ball"
  (id `guide-pip`; made afresh each time, so there is only ever one), with
  Pip (`GUIDE_PIP`, id `guide:pip`: Romp's, never in the book, not on the
  prop shelf) and the stock ball. A coach bar across the top says what to
  tap next, one thing at a time, and the real button glows: choose the
  panel, change it, pick Pip, Say, Walk, Try it, then the ball, Held by…,
  Throw, Try it again. Twelve steps (`LESSON`), each done when the comic
  itself shows it (a walk is in the script, the ball is held), so any way
  of getting there counts, and steps already done are passed over. Leaving
  Pip's comic or *Stop the lesson* ends it; the comic stays to play with.
  Nothing about the lesson is saved. With it: something carried weighs next
  to nothing while it's held (4% of its mass; back on Let go or Throw), or
  its holder could hardly hop along.
- **From a photo.** *📷 From a photo* on a comic's page reads a picture of
  a page drawn on paper, and asks first whether it's a whole page or one
  panel. Then:
  1. *The panels* (a whole page only): the paper is found on the table
     (rows and columns that are mostly grey, ink included; wood is too
     colourful), cleaned as Photo does, and read at 500 across. A row is a
     border when its long, nearly unbroken pieces (each a fifth of the page
     or more, smeared ±1.8% up and down for a slanted or wavy hand-drawn line)
     add up to 74% of the width: on the reference page borders cover 81–85%,
     a desk drawn inside a panel 62–66%. The tall gaps between borders are
     panels; a vertical line down 90% of one splits it into panels side by
     side, and the outermost verticals near the ends trim it. Drag a corner
     or the middle to fix one; *+ Panel*, *Remove panel*.
  2. *Who's who*: blobs of ink in each panel are suggested as spots (a
     slight smear joins one figure's strokes; blobs whose ink lies along their
     own edges are leftovers of a border and are dropped). Drag a box round
     anyone missed. For each spot: *Trace it* (the drawing card with that
     part of the photo under the pad), *From my book*, *Draw new*, *= Bob*
     (the same as someone already chosen in this photo), *Words* (pick who in
     that panel says them, type them) or *Skip*.
  3. *Make the page*: the panels where they were drawn, on a page the photo's
     shape; each chosen spot stands where it was drawn, at the size nearest
     to how tall it was drawn; words become *say* steps in reading order.
     An empty page is filled; otherwise the page is added. The photo itself
     is never kept.
- **Sets.** *🏞 Set* puts a set behind a panel: built in (*Hills*, *A room*,
  *The park*) or drawn on the drawing card (*+ Draw a set*; trace one with
  Photo too). A set covers its panel with its bottom on the floor, and its
  lines are solid (edges on the panel's ground, so everything treats them as
  ground): characters stand on drawn hills, bump into drawn walls, jump onto
  a drawn table. Fills are only colour. *Just for show*, on a set's drawing
  card only (which has no Tinker, since a set never moves, and no place
  guide), makes a line only colour too: a swipe switches each line it
  touches once, solid to just for show or back (one step for Undo), and the
  pad draws those lines dashed. For speed lines, splashes and a bubble's
  leftover tail, which would otherwise be walls. The line keeps `deco: 1`;
  the eraser keeps it on both halves. *Change* on one of your sets opens it
  on the drawing card again; *Save the set* changes it in place, so every
  panel with it changes. Sets are kept on their own shelf,
  `romp:sets:v1` (`{v: 1, sets: [{id, name, strokes, made, edited?}]}`; a
  stroke may carry `deco: 1`, which an older build just treats as solid); a
  removed set leaves its panels with none. With a set, someone new in a panel starts
  up high and drops onto it.
- **No hearts in a comic**: characters don't greet each other there; the
  story says who likes whom.
- **Next** on the play bar goes to the next panel at once; a tap on the
  panel moves the script along first.
- **The same each time.** Each panel keeps a seed, and while it plays
  `Math.random` is a generator seeded from it, so a panel plays out the same
  way every time.
- **One world at a time.** A playing panel borrows Romp's machinery: the
  world, its characters and settings are set aside and put back exactly when
  it stops. Nothing of Romp's is saved while a panel plays.
- **It lives in Romp's page**, as Squiggle does, not a page of its own: only
  one panel is ever alive, so it can use Romp's world directly instead of
  splitting Romp's code into a shared file.

## Saved data

Four keys, each with a `v` inside and each going read-only when it meets data
from a newer build:

- `localStorage["romp:world:v1"]` — the world: `{v: 6, layout, chars: [{id,
  strokes, x, y, a, stars, book?, hinges?, thing?}]}`. v2 added `book`, the page a
  character came from; v3, fills in `strokes`; v4, `hinges`; v5, muscle
  hinges and springy ink; v6, `thing: true` (Just a thing). Older worlds load
  unchanged and are saved back as the current version. A character in parts
  is saved by its main part's place; the rest are rebuilt where they were drawn.
- `localStorage["romp:book:v1"]` — the book: `{v: 5, doodles: [{id, name,
  strokes, hinges, stars, made, edited?, thing?}]}`. v2: fills in `strokes`; v3:
  `hinges`, `[[x, y], ...]` in pad units (older pages migrate to `[]`); v4:
  `[x, y, 1]` is a muscle hinge, and springy ink is a colour index of its own;
  v5: `thing: true` (Just a thing; any other value is dropped).
- `localStorage["romp:squiggle:v1"]` — Squiggle: `{v: 3, count, drawings:
  [{id, name, seed, base, strokes, made, book, by}], current: {seed, base,
  strokes, name, by} | null}`. `base` is the squiggle's lines, kept as drawn so a
  later change to the squiggle maker never alters a saved drawing; `book` is
  the page it was sent to; `by` is who made the squiggle (`null`: the game,
  and `seed` 0 for a friend's). v2 added `by`; a v1 gallery loads with `by: null`.
  v3: fills in `strokes`.
- `localStorage["romp:prefs:v1"]` — `{v: 1, penLock}`. No `penLock` yet means
  nobody has chosen, so the first Pencil turns it on.

Strokes are small integers (pad units, width × 10), so both stay small. A
stroke is `{c, p: [x, y, w10, ...]}`; a fill is `{c, f: [row, from, to, ...]}`
on the 4-unit grid. A build from before fills meets a newer version number
and goes read-only, rather than dropping a drawing it can't read.
Sprites and colliders are rebuilt from strokes on load.

`romp:comics:v1` holds the comics: `{v: 7, comics: [{id, name, made, pages:
[{aspect, panels: [{x, y, w, h, seed, cast: [{doodle, x, y, size, facing, tilt, heldBy?, thing?}],
beats: [{who, do: "walk", to} | {who, do: "say", text} | {who, do: "drawin" |
"popin" | "rubout" | "vanish"} | {who, do: "fly" | "throw", x, y} | {who, do:
"letgo"} | {who, do: "closeup" | "follow" | "zoomout"}, when]}]}]}]}` (v2
adds coming and going, v3 Fly, v4 holding, v5 camera steps, v6 things and
stock props, whose `doodle` is a `prop:` id, v7 the guide's comic, whose
star's `doodle` is `guide:pip`; older ones load as they are); `heldBy` is the holder's place in the cast; `who`
is a cast member's place in the cast, `when` is open, tap, with or after. Page and panel positions are fractions; `doodle` is a book
page's id. A doodle removed from the book leaves an empty place in its panels
(the book's Remove names the comic first). Newer data: read-only.

## Tests

`scripts/test/romp.mjs` boots a copy of the page with Planck inlined and
checks the places, the shape → movement rules, palm rejection, the bridge,
the spring, the tunnel, the doodle book (keep, rename, change, drop in, send
home, remove), Pencil only, the Pencil-wins and palm-tap rules, Squiggle (300
squiggles against the rules, a turn, the gallery, sending to the book, making
one for a friend), saving, the v1 → v2 migrations and the read-only rules;
and, from 2 Dec 2026, More colours, Fill (closed, open, recolour, erase, in
Squiggle), the weight of fills (centre of mass, weebles, leaning), Tilt and
shake (permission, orientation, a rotated screen, shakes either sign, a wall
as the floor, the lid), and Tinker (where hinges split a doodle, the tools,
Wiggle, parts in the world, stars, springy chains, muscles that take turns,
saving and the migrations). 273 checks.
