# CV / Portfolio — Agent Handover

Last updated: 2026-08-25. This documents an in-progress **editorial redesign** of Tinaye
Samuel Chibanda's portfolio so a new agent can pick it up cleanly.

---

## 1. What this is

- A **static site** (vanilla HTML/CSS/JS, no build step) deployed via **GitHub Pages**.
- Repo: `~/Github/CV` · remote `git@github.com:TinayeSC/CV.git` · branch `main`.
- Two files do almost everything for the CV page: **`cv.html`** (~1060 lines; markup + one big inline
  `<script>` at the bottom) and **`cvsheetcss.css`** (~1540 lines).
- Preview the CV page by opening `cv.html` in a browser (the 3D front page needs a server, see the end). It is deployed by the user manually
  (do not deploy for them).

### ⚠️ Hard rules
- **NEVER `git commit`, push, or deploy without explicit permission.** The user deploys.
- **Don't invent facts/claims.** The user cares a lot about accuracy (see §6). If unsure about
  a number, project detail, or wording, ask.
- Content is warm-dark, editorial, minimalist — see §3. Keep that identity.

---

## 2. Current state & the IMMEDIATE next task

The site was overhauled from boxy hover-heavy cards into a flat, list-led editorial layout.
**Both items below are now DONE** (Aug 25, alchemical-theme pass):

### ✅ Giant book covers → apothecary shelf
The Goodreads widgets rendered covers at ~half the viewport: its own injected rule
`.gr_grid_book_container { width: 100% !important; }` (~line 629) beat the later `width: 92px`.
Fixed in the alchemical layer with `#id`-scoped `!important` rules (§9 of that layer), which
also style Currently Reading as a single scroll shelf and Favourites + Finished as books
standing on wooden ledges inside a wooden cabinet.
**The ledge alignment is arithmetic:** cover height `132px` + row-gap `16px` = a `148px`
repeating period, and the shelf gradient stops are hard-coded to it. Change either and the
stops must move with it.

### ✅ Spatial / alchemical dark theme
Layered on top of the editorial bones (it does not replace them) — see §3a.

---

## 3. Design system & decisions (all locked with the user)

- **Palette:** warm near-black + parchment. `--bg:#060504`, `--text:#f4ede0`,
  `--accent:#c5c2bb`, plus a warm signal `--signal:#d8b06a` for CTAs/contact. Tokens live in
  `:root` (top of CSS) and in the "EDITORIAL REDESIGN LAYER" (bottom).
- **Type:** Fraunces (italic display/headings — the signature), Inter (body), JetBrains Mono
  (labels/tags). Loaded from Google Fonts in `<head>`.
- **Layout:** list-led editorial. Cards were flattened into **hairline-ruled full-width rows**
  (see `.card` override in the editorial layer). Grids forced to single column.
- **Numbered chapters:** `<span class="sec-num">01 — About</span>` above each `<h2>`.
- **Reference:** the user likes `thomasbale.com` (minimal, numbered, list-led). Echo the
  *restraint*, don't copy it.
- **Skills used** (in `~/.agents/skills/`, read the SKILL.md files directly — the `Skill` tool
  can't invoke them, they're not registered): `build-awwwards-quality-sites` (overall method),
  `editorial-portfolio-chapters` (the aesthetic), `staggered-word-reveal` (heading reveal).
- User preferences: **doesn't mind a long page** (do NOT shorten for length's sake — they said
  so explicitly). Likes to write, but wants most text **hidden by default** (progressive
  disclosure). Wants "cool/flashy but not tacky"; hover motion is fine now.

---

## 3a. The alchemical spatial layer (Aug 2026)

The last block of `cvsheetcss.css`. It sits **on top of** the editorial layer — same list-led
bones, same type, plus depth and an alchemical palette. Three rules govern it:

1. **Space** — a fixed `.aether-field` behind everything, in three planes at different parallax
   depths: `.af-nebula` (slowest), `.af-floor` (a perspective grid receding to a horizon),
   `.af-motes` (fastest). It sits at `z-index:-1`, which works only because the page colour was
   moved from `body` onto `html` — don't put a background back on `body`.
   ⚠️ **`.af-floor`'s near edge must stay at `bottom:0`.** It is also the rotation origin; move it
   below the viewport and the whole plane projects off-screen (this happened once already).
2. **Light** — one warm key (gold, following the cursor) and one cool fill (aether violet). Every
   edge highlight is on top, every shadow falls below and cool.
3. **Matter** — alchemical metals as tokens: `--au` gold (the signal), `--cu` copper, `--hg`
   quicksilver, `--vitriol` green, `--spirit` violet. `--signal` is now an alias of `--au`.

Signature pieces: the counter-rotating **sigil** behind the hero portrait; **chapter glyphs**
(sol · fire · sulphur · air · mercury · earth · luna) injected into each `.sec-num`; editorial
rows that **lift into a lit glass slab** on hover with a specular highlight tracking the cursor;
the nav as a **floating capsule rail** (≥880px only).

Glyphs are **drawn as SVG `<symbol>`s** in a sprite at the top of `<body>`, not typed — the
Unicode alchemical block (U+1F700…) has patchy font coverage outside macOS.

Everything degrades: no JS → static field, `prefers-reduced-motion` → all drift, rotation and
lift stop while the depth stays. `<700px` drops the motes and dims the floor.

---

## 3b. The chapter rail, the descent and the tunnel (Aug 2026)

The part that makes scrolling itself the effect. **This was built loud and then deliberately
cut back** — the user's words were "less tacky, more professional." Read the restraint below as
a decision, not an unfinished state; if you add ornament back, add it knowing it was removed
once.

**`CHAPTERS` is the single source of truth.** One array at the top of the spatial IIFE defines
the seven chapters (number, name, glyph, href). The glyph beside each heading, the mark on the
chapter rail and the gate in the descent are all built from it, so they cannot disagree.

### The chapter rail — one quiet index, left margin
Fixed, scroll-driven, `pointer-events: none`, aria-hidden. Seven small marks on a thread, with
a fill showing read-progress. The current chapter is simply **the one that is not dimmed** — no
glow, no halo, no scaling. Gated on `html.athanor-on`; hidden below 1200px.

*Removed in the restraint pass:* a right-hand alembic that filled with gold and emitted rising
bubbles, travelling tick rulers on the top and bottom edges, and counter-rotating ring
apparatus in two corners. Together they were the main thing reading as tacky.

### The descent — the page stops going down and starts going in
A pinned 3D corridor after the stats band. Seven gates at fixed depths (`z = -(i+1) * 1000`);
the stage dollies forward through them across **~2.6 viewports** of pinned scroll (was 4.2).
Each gate names the chapter behind it and is a real link, so it doubles as a contents page.
Drawn as drafting, not spectacle: thin unfilled circles, small marks, a caption you read.
- **The gate rings do not spin, on purpose.** They are already moving toward you; rotation on
  top of that is the difference between depth and a screensaver.
- Ring opacity and **caption opacity use different envelopes** (`--lo` is tighter than the gate
  spacing, so you read one chapter name at a time). Seven captions at the vanishing point is
  unreadable mush. Don't unify them.
- Gates must travel to **positive z** to fly *past* the camera — at `z >= perspective` they are
  behind the viewer, hence the `visibility: hidden` cutoff.
- Don't shorten the pin much below 2.6 viewports: seven gates then pass too fast to read.

### The tunnel — every chapter arrives out of a little depth
Each `<section>` after the descent gets `transformPerspective: 1600, z: -340 → 0` scrubbed on
entry (was `-1000`, opacity from `0.25`; now from `0.55`), with `transform-origin: 50% 0%`.
**Deliberately shallow** — a deep swoop on every chapter of a CV reads as a showreel. It settles
at z:0 and is then read completely normally: full size, crisp text, working iframes. That is
also why the sections are not viewport-locked tunnel stages; the content here is long-form with
live demos and steppers, and stages would have wrecked it.

*Removed in the restraint pass:* the large `.chapter-gate` ring that flew at each section
heading.

### ⚠️ Gotchas, all of them load-bearing
1. **GSAP is a deferred `<script>`; the inline script is not.** So `window.gsap` does not exist
   while the spatial IIFE is parsing. Tunnel setup therefore runs in `buildTunnel()` on
   `DOMContentLoaded` (which fires *after* deferred scripts). Checking `window.gsap` inline
   silently disables the whole tunnel — this bug already happened once.
2. The pin `end` is a **function** (`() => '+=' + innerHeight * 2.6`) so it recomputes on
   refresh/resize. A fixed px string strands the pin at the old viewport height.
3. `tunnel-on` must be added to `<html>` **before** any ScrollTrigger measuring, or the descent
   is still `display:none` when it is measured.
4. Everything is gated: no JS, no GSAP, `prefers-reduced-motion`, width < 820 or height < 560
   all fall back to the plain document (verified — see §5).

---

## 3c. The professional pass (Aug 2026) — READ BEFORE ADDING ORNAMENT

The last block of `cvsheetcss.css`. The user asked twice for this to look more professional;
this layer is the answer, and it is **last on purpose** — it overrides the alchemical layer,
which overrides the editorial layer. Order is the mechanism. Don't reshuffle the blocks.

### Structure
- **Records are a ledger.** `.card` is a two-column grid at ≥900px: a 168px meta column
  (period, language tag) and the measure. `display: contents` on `.work-head` lets a title and
  its tag split across both columns without touching the markup. Below 900px it reverts to a
  single column, and nested small-builds cards stay `display: block`.
  ⚠️ CSS grid stretches children, which **centres a `<button>`'s label** across the whole
  measure — `.more-toggle` is pinned with `justify-self: start`. Any new button in a card needs
  the same.
- **One heading hierarchy.** Reading/Writing sections were running at half the scale of the
  numbered chapters with an ad-hoc gold diamond. They now use `.section-head` with a
  **`.sec-label`** ("Reading — Finished", "Writing — Blog", …).
  ⚠️ `.sec-label` is deliberately **not** `.sec-num`: JS injects a chapter glyph into every
  `.sec-num`, and there are exactly seven of those. Using `.sec-num` here would add phantom
  chapters and desync the rail and the descent gates.
- **The subscribe form** was the one component the redesign never reached (rounded panel, filled
  cream button). It is now flat and hairline like everything else. Its formspree `action`,
  `method`, `type=email` and `required` are untouched — don't lose them.

### Restraint
Every glow on the page is off or halved: stat numerals, chapter glyphs, meters, the progress
bar, link underlines, the contact finale. Also:
- **The portrait** is near-monochrome and warmed (`grayscale(88%) … sepia(0.22)`). The source
  photo is a formal one on a **blue studio backdrop**, which fought the warm dark page badly.
  If the photo is ever replaced, revisit this filter rather than keeping it blindly.
- **The sigil** behind the portrait is down to `opacity: 0.16` — felt, not read.
- **The depth field** lost its green spread; warm + one cool only. The floor grid is at 0.22.
- **The shelf** is no longer wood-grain. Real timber against a flat editorial page read as a
  stage prop, and — more practically — **ad blockers routinely block the Goodreads widget**,
  which used to leave a large empty brown slab. It is now a hairline case with a shelf line,
  and `:empty` widgets are hidden entirely.

### Known content gap (not a bug — do not invent a fix)
**Work Experience entries have no dates**, so their meta column is empty while Education's is
filled. The layout is ready for them; only the user can supply them. Same for the Wikipedia
card's mechanism and the hero/contact copy (§6).

---

## 4. How the page works (JS is one inline `<script>` at the bottom of index.html)

- **Reveal on scroll:** elements with class `.reveal` fade/rise in. `<html>` gets `gsap-ready`
  (added optimistically in a `<head>` script) which sets `.reveal { opacity:0 }`; an
  IntersectionObserver then `gsap.to(...)` reveals them. **Fail-safes:** if GSAP fails to load
  or `prefers-reduced-motion`, `gsap-ready` is removed so everything shows; plus a `load`
  timeout reveals anything still hidden. GSAP + ScrollTrigger load from CDN (`<head>`, deferred).
  **Lenis smooth-scroll was removed** — it fought `scroll-behavior:smooth` and felt broken;
  native scroll only now.
- **Word-reveal headings:** elements with `.word-reveal` (hero h1, contact h2) are split into
  `.wr-word` spans by JS and revealed word-by-word; `aria-label` preserves the accessible name;
  no-JS shows plain text.
- **Progressive disclosure:** any `.card > p` longer than ~260 chars is auto-clamped to 3 lines
  with a "Read more +" toggle (JS-applied, so no-JS shows full text).
- **Demo loader:** `.demo` blocks are compact **click-to-expand bars**. Clicking `.demo-play`
  adds `.loaded` (expands height) and injects an `<iframe src=data-demo>`. Used by FirstTouch,
  Filmbook, the Warehouse Agent, and the two AI demos. The **Feather/Quill** booking iframe loads eagerly
  and auto-resizes via a `postMessage('quill-embed-height')` listener.
- **Pipe steppers:** `.pipe` containers (`#pipeCW1` dartboard, `#pipeCW2` stereo, `#pipeDiss`
  dissertation figures) are image steppers built from JS arrays (chips + prev/next + caption).
  `pipe-zoom` opens the current image full-size.
- **Dissertation demo:** `#llmBars` (memorisation comparison), a prompt playground, and an
  interactive Prolog grammar tree — all built from JS data inside the script block.

- **Spatial layer (last IIFE in the script):** injects the chapter glyphs, then runs **one** rAF
  loop that writes every parallax channel the CSS reads (`--px`/`--py` damped pointer, `--sy`
  scroll, `--mx`/`--my` key light) plus the `.scroll-progress` `scaleX`. One loop on purpose —
  the field, sigil, cursor light and progress bar can then never drift out of sync. It damps to
  rest and stops. Per-row `--cx`/`--cy` (the slab's specular highlight) are set in the same
  pointermove handler, measuring only the hovered row's rect.

Demo asset folders in the repo: `dissertation-demo/`, `ipcv-demo/` (cw1/cw2), `warehouse-agent-demo/`,
`multi-agent-maze-demo/`, `wikipedia-identity-demo/`, `videobook-demo/`, `gol-demo/`,
`sketch-demo/`, `linkedlist-demo/`, `capstone-demo/`, `scotland-yard-demo/`, `oracle-run-demo/`
(oracle currently unused/commented).

- **Capstone demo (`capstone-demo/`):** the Django site from the `my_django-projects` repo,
  served without a server. The four templates and their stylesheets are pasted verbatim into
  inert `<template>` / `<script type="text/css">` blocks and rendered into a **same-origin
  `srcdoc` iframe**, so the site's own CSS gets a real document (`html{background:black}`,
  `position:fixed`) instead of leaking into the shell. Bootstrap is a hand-cut subset of only
  the classes the templates use, loaded first so the project's `.btn` still wins. Links inside
  the frame are intercepted on `load` and routed by pathname — the repo's nav hrefs are
  hardcoded `//127.0.0.1:8000/...`, left as-is. The rail's URLconf chain and the console's
  status codes/byte counts are real, taken from the templates and a `runserver` log, including
  the **301 on `/home`** (APPEND_SLASH). The site is rendered at a **1280px logical width and
  CSS-scaled** to fit the frame, because `home_page.css` pins its copy with `margin:0 250px`.
  `#/merch` etc. deep-links a route; it uses `replaceState`, not `location.hash`, so it can't
  hijack the visitor's Back button from inside the CV. Assets are recompressed (16s muted video
  loop, webp product shots, the 29-page PDF lookbook rasterised to webp) — ~1.3 MB in total.


- **Filmbook demo (`videobook-demo/`):** source is in `videobook-demo/src/` (`page.html`, `app.js`,
  `elements.json`, `narration.json` with the word timings, images and depth maps); `node videobook-demo/build.mjs` inlines it into
  `index.html`. The build no longer reads `~/Github/videobook`, so renderer changes made there do
  not arrive here by themselves. `#scene-7` opens the seventh scene; `?embed=1&dwell=8` is the
  silent, self-advancing version the CV card uses.

- **Scotland Yard demo (`scotland-yard-demo/`):** one self-contained file, no assets. Covers
  **both** repos: `~/Github/Scotland-Yard` (cw-model, the pair-programmed rules engine, plus
  the finished cw-ai) and `~/Github/ScotlandYard-AI` (the standalone repo the AI was built in,
  2–24 Apr 2024; same `artifactId`). `MyGameStateFactory` (makeSingle/DoubleMoves, the
  constructor, `advance`) and `MyAi` (dijkstra, scoreGame, pickMove) are transcribed statement
  by statement, quirks and dead code kept. The board is the unit's own `graph.txt` + `pos.txt`
  (199 nodes, 467 edge records over 436 pairs), inlined at build time. `java.util.Random` and
  `Collections.shuffle` are reimplemented exactly, so a seed deals the same board as the JavaFX app.
  - **Two departures, both stated in the file's header comment:** `advance` copies instead of
    mutating (so Back works), and `HashSet<Move>` iteration order is not reproduced.
  - **The detectives' auto-play is not coursework code** — a greedy chaser written for the demo,
    labelled as such. `MyAi` only ever played Mr X.
  - **It can legitimately end in an exception.** With every detective stranded, the model hands
    the turn back to Mr X without checking the log, so `setup.moves.get(24)` runs off the end.
    The demo stops and names it. Measured on Auto, seeds 1–40: 30 detectives win, 10 throw,
    0 escapes — the 10 are exactly the 10 that reach move 24. Don't "fix" this; it's the finding.
  - Rebuilt from three scratchpad parts concatenated (`part-a.html` + generated data/Java
    excerpts + `part-c.js`). To regenerate the data or the source excerpts, re-run the Python in
    the session notes against the two repos; otherwise just edit `index.html` directly.

---

## 5. How to verify changes (important — there's a gotcha)

Render with headless Chrome and read the PNG:
```bash
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
"$CHROME" --headless --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size=1300,2400 --screenshot=/tmp/cv.png \
  "file:///Users/tinayesamuelchibanda/Github/CV/index.html"
```
- **Gotcha:** the page is very tall and reveal-gated. In a static full-page screenshot,
  far-down `.reveal` content stays hidden (IntersectionObserver only fires on real scroll), so
  big black regions in a tall screenshot are usually an artifact, NOT a bug. To check a specific
  far-down section reliably, **build a tiny standalone test HTML** with just that component +
  the candidate CSS and render that (that's how the bookshelf was validated).
- **A static screenshot cannot test the descent or the tunnel at all** — both are scrub-driven,
  so they only exist at a scroll position. Drive a real headless Chrome over CDP instead. Node
  25 has a global `WebSocket`, so this needs no dependencies:
  ```bash
  "$CHROME" --headless --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --window-size=1400,900 --remote-debugging-port=9222 --user-data-dir=/tmp/cdpprofile \
    about:blank &
  # then: fetch http://127.0.0.1:9222/json/list → connect to webSocketDebuggerUrl →
  #       Page.navigate, wait ~4s for the GSAP CDN, Runtime.evaluate `scrollTo(0, y)`,
  #       wait ~1.4s for the scrub to settle, Page.captureScreenshot.
  ```
  Use `Emulation.setEmulatedMedia` with `prefers-reduced-motion: reduce` and
  `Emulation.setDeviceMetricsOverride` to check the fallbacks in the same run.
  Two traps that will fool you into reporting phantom bugs:
  `html { scroll-behavior: smooth }` means **`scrollIntoView` has not finished when you measure**
  (set `scrollBehavior='auto'` first), and the demo loader does `wrap.innerHTML = ''`, so the
  button you clicked is **detached** — grab `.demo` before clicking, not after.
- Always JS-syntax-check after editing the script:
  `python3 -c "import re;h=open('index.html').read();open('/tmp/j.js','w').write(max(re.findall(r'<script>(.*?)</script>',h,re.S),key=len))" && node --check /tmp/j.js`
- Check `<section>` balance: `grep -c '<section' index.html` vs `grep -c '</section>'`.
- Scratchpad for temp files: `/private/tmp/claude-501/-Users-tinayesamuelchibanda/21d87fdb-54aa-45e1-bd01-bd954a2f96a6/scratchpad`.

---

## 6. Content accuracy notes (do not regress these)

- **Dissertation claims were corrected for honesty** against the actual thesis
  (`~/Desktop/Y3/Lit Review/Thesis3`). The data-efficiency claim is **unproven/open**; the
  headline win is *lowest verbatim memorisation* + *3-of-4 downstream metrics at matched 100%*.
  Do NOT reintroduce "matched a baseline on 50%/5% of the data as proof."
- **Hero + contact copy are agent-written and need the user's sign-off:** hero
  "Building at the edge of AI." / its lede; contact "Let's build something." Flag for approval.
- The **Wikipedia Identity Deduction** card description is a best-guess — the user should verify
  the actual mechanism.
- The user edits content directly (they've changed the lede, the `currently` list, LinkedIn URL,
  the CV PDF filename `Files/publicCV_240826.pdf`, About → "graduated 2:1"). Re-read before edits.

---

## 7. Backups & TODO

- **Backups:** `index.html.bak-alchemy-20260825`, `cvsheetcss.css.bak-alchemy-20260825`
  (pre-alchemical-theme — revert these two to get the plain editorial look back), plus
  `*.bak-overhaul-20260824` (pre-overhaul) and `*.backup-20260807`.
- **Open TODO / polish ideas** (none urgent; get user direction first):
  1. ✅ done: apothecary shelf + alchemical spatial theme (§2, §3a).
  2. Confirm the hero/contact copy with the user (§6).
  3. Optional: numbered sections currently stop at the six main chapters; Reading/Blog/Books
     have no number — unify if desired.
  4. Optional: the nav still lists "version" (the footer) — consider replacing with "contact".
  5. The user's standing feedback: keep refining the editorial look; they'll point out specifics
     after scrolling the live page.
- There's a stale `Old CV/` folder and `oracle-run-demo/` (its card is commented out in the
  Projects section) — leave unless asked.

---

## 10. The painting is the site (Nov 2026)

**Read this before §2–§9: it supersedes the page chrome they describe.** The nav pill,
glyph rail, depth field, tunnel, hero and stats strip are gone or parked. Not committed
or deployed at the time of writing. The previous iteration is kept as
`index.html.bak-scene-20261116` / `scene.css.bak-scene-20261116`.

### What it is
One oil painting of Samuel as an alchemist sits behind the whole site. At rest the page
is that painting and nothing else. Each object in it is a chapter of the CV.

- **Point at an object:** the room goes dark around it and its title shows. Hold for
  `DWELL` (900 ms) or click, and the chapter's page is set in the dark beside the object.
- **Scroll:** every title shows, then the chapters follow in order. Between two chapters
  the window is empty and dark, and one object gives way to the next.
- **The frame (top left, only inside a chapter):** a miniature of the painting. Hover it
  to open a map; click an object to go there, or the picture to go back. `Esc` also goes
  back; `←` / `→` step between chapters.
- **Under 1160px wide, or with no script:** the painting is just the first screen, and
  each section opens with its object's cut-out (`.relic`).

### Where it lives
- `scene.css` — everything: tokens and type, the painting, chapter layout, the frame,
  and the retune of the older components. Its header comment explains the model.
- `index.html` — `<nav class="atelier" id="scene">` at the top of `<body>`; sections
  carry `data-ch="…"`; the script at the very bottom ("THE PAINTING") runs it.
- `Photos/scene/` — `scene.webp`, `scene-1600.webp`, `mask-*.webp` (cut-out alphas),
  `relic-*.webp` (the cut-outs as images).
- `cvsheetcss.css` is untouched; `scene.css` overrides it.

### Things that will bite
- **All coordinates are generated.** `--cl/--ct/--cw/--ch` (mask box) and `--hl…` (hit
  box) on each `.spot` are percentages of the painting, derived from the masks. `--tx/--ty`
  (title position) are hand-placed. A new painting means new masks and new numbers.
  The masks were made with OpenCV GrabCut plus hand-placed hints; the brazier is drawn
  by hand because the wall behind it is the same colour.
- **Layout is computed, not declared.** The script measures where each object is on
  screen, decides where it rests (`REST` table: dock side, page side, scale) and writes
  `--zx/--zw` (and `--zgap/--z2w` for About) on each section. About is the only chapter
  whose object stays exactly where it is in the painting, with text on both sides.
- **Sections must stay `position: relative`** or the fixed painting paints over them.
- **The old "Alchemical spatial layer" script is parked** with an early `return`
  (glyph rail, tunnel, pointer parallax). Its markup is deleted. Do not remove the
  `return` without restoring the markup.
- **The smoke** over the brazier is an SVG displacement filter (`#smoke`, `.scene-smoke`).
  Delete the `.scene-smoke` div to make the painting perfectly still.
- **The bird and the writing hand move** (`.scene-live`). They are not video: each is the
  painting's own pixels cut into pieces (`Photos/scene/live-*.webp`: bird body, two wings,
  hand-with-quill) and moved a few pixels by CSS keyframes over a painted-in background
  ("plate"). The user supplied an AI video clip for this, but the model had redrawn the
  room (16:9, a different white dove, 864x496), so it was used only as a reference for
  the motion. The live layers fade out whenever the room darkens or the titles are up,
  because the lit cut-outs are still images. Delete the two `.scene-live` divs to stop them.

### What the user asked for (do not undo)
- At rest: just a photo. No nav, buttons, markers or credits.
- Hover effects must be believable: object-shaped masks and light, never a box that grows.
- Labels are his own section headings with a plain subtitle. He rejected invented
  alchemical titles ("The Great Work").
- He wanted the page rendered in the blank space around the object, and a site that
  does not look like other portfolio or big-tech sites.

### Content moved, not removed
- The hero (tagline, "now / building / interning / modules", links, photo) and the stats
  strip now live inside `#About`.
- "Finished Books" moved up beside the other two shelves. The footer's "Last updated"
  line is the last line of `#contact`.
- Section numbers are roman (I–X); Reading and Writing became chapters VIII and IX.

## Which page is which (24 Dec 2026)

- `index.html` is the **front page**: the walking world, a 3D woodcut in which the avatar
  walks from chapter to chapter.
- `cv.html` is the **CV itself** (the scroll and tapestry page). It was called `index.html`
  until this date, so older notes in this file that say `index.html` mean `cv.html`.
- `world.html` only redirects to the front page.

**Edit the CV only in `cv.html`.** `world.js` reads the chapter text out of it on each
load, so a new card in an existing section appears in 3D by itself. A new section, or
images inside a card, need a change in `world.js`.

- `world-scene.js` draws everything (three.js r160, kept in `vendor/`; no models, no
  build step). `world.css` styles the sheets.
- The front page needs a web server to preview (`python3 -m http.server`), because it
  fetches `cv.html`; opening the file directly will not load the chapters.
- One scroll walks one chapter. Choosing a chapter two or more away goes by portal.
