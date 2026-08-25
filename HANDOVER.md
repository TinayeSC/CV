# CV / Portfolio — Agent Handover

Last updated: 2026-08-25. This documents an in-progress **editorial redesign** of Tinaye
Samuel Chibanda's portfolio so a new agent can pick it up cleanly.

---

## 1. What this is

- A **static site** (vanilla HTML/CSS/JS, no build step) deployed via **GitHub Pages**.
- Repo: `~/Github/CV` · remote `git@github.com:TinayeSC/CV.git` · branch `main`.
- Two files do almost everything: **`index.html`** (~1060 lines; markup + one big inline
  `<script>` at the bottom) and **`cvsheetcss.css`** (~1540 lines).
- Preview locally by opening `index.html` in a browser. It is deployed by the user manually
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
  Filmbook, lec-agent, and the two AI demos. The **Feather/Quill** booking iframe loads eagerly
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

Demo asset folders in the repo: `dissertation-demo/`, `ipcv-demo/` (cw1/cw2), `lec-agent-demo/`,
`multi-agent-maze-demo/`, `wikipedia-identity-demo/`, `videobook-demo/`, `oracle-run-demo/`
(oracle currently unused/commented).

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
