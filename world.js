/* THE WALKING WORLD — the page half.
   1. The words. They are read out of the CV page itself (body data-cv), so
      there is one copy to keep up to date. Each chapter becomes one sheet;
      each entry shows title, role and date, and opens for the rest.
   2. The walk. The sheets are ordinary page content with a stretch of road
      between them, and the page runs on rails: one scroll walks to the next
      chapter, scrolling up turns round and walks back, choosing a numeral
      further off goes by portal. world-scene.js does the drawing. */
(function () {
  'use strict';
  const body = document.body, road = document.getElementById('road'), way = document.getElementById('way');
  const CV = body.dataset.cv, BASE = body.dataset.base || '', PAGE = BASE ? BASE + 'cv.html' : CV;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const CH = [
    ['about', 'I', 'About Me'], ['building', 'II', 'What I’m Working On'], ['projects', 'III', 'Projects'], ['education', 'IV', 'Education'], ['events', 'V', 'Hackathons and Events'],
    ['work', 'VI', 'Work Experience'], ['toolbox', 'VII', 'Toolbox'], ['library', 'VIII', 'Reading & Writing'], ['contact', 'IX', 'Contact'],
  ];
  const ANCHOR = { about: 'About', building: 'Working', projects: 'Projects', education: 'Education', events: 'Events', work: 'work', toolbox: 'tools', library: 'Blog', contact: 'contact' };

  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
  const text = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');

  /* -- 1. the words -------------------------------------------------------- */
  function fixLinks(root) {
    root.querySelectorAll('a[href]').forEach((a) => {
      const h = a.getAttribute('href');
      if (h[0] === '#') return;
      if (!/^[a-z]+:/i.test(h)) a.setAttribute('href', BASE + h);
      a.target = '_blank'; a.rel = 'noopener';
    });
  }
  function entry(card) {
    const d = el('details', 'entry'), s = el('summary');
    const h = el('h3'); h.textContent = text(card.querySelector('h3')); s.append(h);
    const when = text(card.querySelector('.meta, .lang-tag')); if (when) { const w = el('span', 'when'); w.textContent = when; s.append(w); }
    const pct = text(card.querySelector('.stage')), role = text(card.querySelector('.sub')) || pct; if (role) { const r = el('span', 'role'); r.textContent = role; s.append(r); }
    const b = el('div', 'body');
    card.querySelectorAll('p, blockquote, ul, ol').forEach((p) => {
      if (p.matches('.meta, .sub, .pipe-intro') || p.closest('.llm-demo, .demo, .gallery, .actions, .pipe') || p.parentElement.closest('ul, ol') || (p.closest('blockquote') && p.tagName === 'P')) return;
      b.append(el(p.tagName.toLowerCase(), '', p.innerHTML));
    });
    const acts = el('p', 'acts'), have = new Set();
    card.querySelectorAll('.actions a').forEach((a) => { have.add(a.getAttribute('href')); acts.append(a.cloneNode(true)); });
    card.querySelectorAll('.demo[data-demo]').forEach((x) => { if (have.has(x.dataset.demo)) return; const a = el('a'); a.href = x.dataset.demo; a.textContent = 'Open demo ↗'; acts.append(a); });
    if (card.querySelector('.pipe, .llm-demo')) { const a = el('a'); a.href = PAGE + '#Projects'; a.textContent = 'Figures and demo ↗'; a.dataset.cvlink = 1; acts.append(a); }
    acts.querySelectorAll('a').forEach((a) => a.removeAttribute('class'));
    if (acts.children.length) b.append(acts);
    d.append(s, b); return d;
  }
  function facts(ul) {
    const out = el('ul', 'facts');
    ul.querySelectorAll('li').forEach((li) => { const c = li.cloneNode(true), k = c.querySelector('span'), t = text(k); k.remove(); const o = el('li'), v = el('span', '', c.innerHTML), b = el('b'); b.textContent = t; o.append(b, v); out.append(o); });
    return out;
  }
  const fill = {
    about(doc, sheet) {
      const m = doc.querySelector('#About .about-main'); m.querySelectorAll(':scope > p').forEach((p) => sheet.append(el('p', '', p.innerHTML)));
      sheet.append(facts(doc.querySelector('#About .currently')));
      const n = el('div', 'nums'); doc.querySelectorAll('#About .stat').forEach((s) => { const d = el('div'), b = el('b'), t = el('span'); b.textContent = text(s.querySelector('.num')); t.textContent = text(s.querySelector('.label')); d.append(b, t); n.append(d); }); sheet.append(n);
    },
    toolbox(doc, sheet) {
      doc.querySelectorAll('#tools .tools-group').forEach((g) => { const h = el('h3', 'sub'); h.textContent = text(g.querySelector('.tools-h')); const p = el('p', 'tools'); p.textContent = [...g.querySelectorAll('.tool')].map(text).join(' · '); sheet.append(h, p); });
    },
    library(doc, sheet) {
      const list = (sel, title) => { const u = doc.querySelector(sel); if (!u) return; const h = el('h3', 'sub'); h.textContent = title; const o = el('ul', 'plainlist'); u.querySelectorAll('li').forEach((li) => o.append(el('li', '', (li.querySelector('a') || li).outerHTML))); sheet.append(h, o); };
      const now = shelf(); if (now.length) { const h = el('h3', 'sub'); h.textContent = 'Currently reading'; const g = el('div', 'books'); now.forEach((k) => { const a = el('a'), i = el('img'); a.href = k.url; i.src = k.src; i.alt = k.title; i.loading = 'lazy'; a.title = k.title; a.append(i); g.append(a); }); sheet.append(h, g); }
      list('#Blog ul', 'Blog'); list('#essays ul', 'Essays from university courses');
      const p = el('p', 'acts'); p.style.marginTop = '16px'; const a = el('a'); a.href = PAGE + '#Blog'; a.dataset.cvlink = 1; a.textContent = 'See every bookshelf ↗'; p.append(a); sheet.append(p);
    },
    contact(doc, sheet) {
      sheet.append(el('p', 'lede', doc.querySelector('#contact .lede').innerHTML)); const l = el('p', 'links'); l.innerHTML = doc.querySelector('#contact .contact-links').innerHTML; l.lastElementChild.className = 'main'; sheet.append(l);
    },
  };
  const shelf = () => ((window.BOOKS && window.BOOKS.current) || []).map((b) => ({ title: b.t, url: b.u, src: 'Photos/books/' + b.c + '.webp' }));   // books-data.js
  function generic(id, doc, sheet) {
    doc.querySelectorAll('section[data-ch="' + id + '"]').forEach((sec) => {
      sec.querySelectorAll('.section-head p').forEach((p) => sheet.append(el('p', '', p.innerHTML)));
      let small = false;
      sec.querySelectorAll('.card').forEach((c) => { if (!small && c.closest('.small-builds')) { small = true; const h = el('h3', 'sub'); h.textContent = text(sec.querySelector('.small-builds .sub-head')); sheet.append(h); } sheet.append(entry(c)); });
    });
  }
  const alias = {};                                         // sections that share a chapter: old links to them still arrive
  function build(doc) {
    doc.querySelectorAll('section[id][data-ch]').forEach((s) => { alias[s.id] = ANCHOR[s.dataset.ch]; });
    CH.forEach(([id, no, name], k) => {
      const s = el('section', 'stop'); s.id = ANCHOR[id]; s.dataset.stop = k + 1; s.setAttribute('aria-label', name);
      const sheet = el('div', 'sheet'), h = el('div', 'head'), n = el('span', 'no'), t = el('h2'), i = el('img');
      n.textContent = 'Chapter ' + no; t.textContent = name; i.src = 'Photos/wheel/' + id + '-480.webp'; i.alt = ''; i.width = i.height = 104; h.append(n, t, i); sheet.append(h);
      (fill[id] || generic.bind(null, id))(doc, sheet);
      fixLinks(sheet); sheet.querySelectorAll('[data-cvlink]').forEach((a) => a.removeAttribute('target'));
      s.append(sheet); road.append(s);
    });
    way.innerHTML = CH.map(([id, no, name]) => `<a href="#${ANCHOR[id]}" aria-label="${no}, ${name.replace('&', '&amp;')}">${no}<span>${name.replace('&', '&amp;')}</span></a>`).join('') +
      '<i aria-hidden="true"><svg viewBox="0 0 30 17"><path d="M1 12c4 4 24 4 28 0l-6-2.5C23 4 21 1.500 15 1.500S7 4 7 9.500Z" fill="#9a8350" stroke="#1d1510" stroke-width="1.500"/><path d="M7 9.500c4 1.700 12 1.700 16 0V7c-4 1.500-12 1.500-16 0Z" fill="#2f6238"/><circle cx="21.500" cy="6" r="3" fill="#b5322a" stroke="#1d1510"/></svg></i>';
    way.hidden = false;
  }

  /* -- 2. the walk --------------------------------------------------------- */
  /* The page runs on rails. `at` is the chapter the walker is at or walking to.
     One scroll gesture changes it by one; while the walker is on the road the
     scroll position is worked out from where the walker is, never the other way
     round, so the sheet and the walker cannot come apart. A sheet longer than
     the window scrolls first, and only a new gesture at its end moves on.
     On phones and tablets (`inset`) each chapter is a screen that scrolls by
     itself, so that reading is the device's own scrolling, glide and all; only
     a swipe begun at the end of a sheet is ours, and that one walks.
     Without 3D (or if it is lost) all this is off and the page just scrolls. */
  const G = { t: 0, f: -9, hit: 0, dir: 0, sum: 0, avg: 0, spent: false, edge: true };   // the scroll gesture in hand (push)
  let world = null, stops = [], hat = null, links = [], at = 0, leaping = false, current = -1;
  let y = 0, goal = 0, rate = 16, leg = null, inner = null;               // the scroll position, where it is easing to, and the stretch being walked
  const html = document.documentElement; let inset = false;
  const narrow = () => innerWidth <= 860 || innerWidth / innerHeight <= 1.05;      // as in world.css: sheets cover the picture
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  /* the scroll positions at which a chapter's sheet begins and ends */
  function range(k) {
    if (!k) return [0, 0]; if (inset) { const v = Math.min(stops[k].offsetTop + road.offsetTop, html.scrollHeight - innerHeight); return [v, v]; }
    const e = stops[k].firstElementChild, r = { height: e.offsetHeight }, top = e.offsetTop + road.offsetTop, vh = innerHeight, end = html.scrollHeight - vh, foot = 40;
    let lo, hi;
    if (r.height < vh - 60) lo = hi = top - (vh - r.height) / 2;
    else { lo = top - 30; hi = top + r.height - vh + foot; }
    return [clamp(lo, 0, end), clamp(hi, 0, end)];
  }
  /* how much of the reading side is covered by a sheet, 0..1 */
  function covered() {
    const vh = innerHeight; let c = 0;
    for (const s of stops) { const r = s.firstElementChild.getBoundingClientRect(); c = Math.max(c, Math.min(r.bottom, vh) - Math.max(r.top, 0)); }
    return clamp(c / (vh * 0.4), 0, 1);
  }
  function mark(n) {
    if (n === current) return; current = n; links.forEach((a, k) => (k + 1 === n ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    try { history.replaceState(null, '', n ? '#' + stops[n].id : location.pathname + location.search); } catch (e) {}
  }
  const settled = () => !leaping && !leg;
  function setY(v) { y = goal = v; scrollTo({ top: v, behavior: 'instant' }); }

  const top = (k) => { inner = null; if (inset) stops[k].scrollTop = 0; };       // a sheet is met at its beginning

  /* walk to a neighbouring chapter */
  function step(d) {
    const k = clamp(at + d, 0, stops.length - 1); if (leaping || k === at) return false;
    top(k); at = k; mark(k); idle = 0;
    if (reduced.matches) { world.jump(k * world.SPACING); setY(range(k)[0]); return true; }
    leg = { x0: world.state.x, x1: k * world.SPACING, y0: y, y1: range(k)[0] }; world.goTo(leg.x1); return true;
  }
  /* Choosing a chapter further off: a portal, not a dash past everything in between. The
     sheets fade, the page moves while they are hidden, and the new one rises
     once the walker has stepped through. */
  function leapTo(k) {
    if (leaping || !running) return;
    if (k === at) { if (!leg) { goal = range(k)[0]; rate = 9; } return; }
    // next door is a walk, as if scrolled (unless the walker is still a long way off, which would be a dash)
    if (reduced.matches || (Math.abs(k - at) === 1 && Math.abs(k * world.SPACING - world.state.x) < world.SPACING * 1.2)) { step(k - at); return; }
    leaping = true; leg = null; top(k); at = k; idle = 0; html.classList.add('leaping'); mark(k);
    const land = () => setY(range(k)[0]);
    world.leap(k, { swap: land, arrive() { land(); world.goTo(k * world.SPACING); leaping = false; html.classList.remove('leaping'); } });
  }
  /* once a frame: the walker's place on the road gives the page's */
  function follow(dt) {
    if (leaping) return;
    if (leg) {
      const x = world.state.x, p = clamp((x - leg.x0) / (leg.x1 - leg.x0 || 1), 0, 1);
      y = goal = leg.y0 + (leg.y1 - leg.y0) * p; if (Math.abs(x - leg.x1) < 0.03) { y = goal = leg.y1; leg = null; G.hit = performance.now(); }
    } else {
      if (Math.abs(scrollY - y) > 3) {                      // something else moved the page (find, or Tab to a link): keep to this sheet
        const [lo, hi] = range(at); y = goal = clamp(scrollY, lo, hi);
      }
      y += (goal - y) * (1 - Math.exp(-dt * rate)); if (Math.abs(goal - y) < 0.4) y = goal;
    }
    if (inner !== null) { const s = stops[at]; s.scrollTop += (inner - s.scrollTop) * (1 - Math.exp(-dt * rate)); if (Math.abs(inner - s.scrollTop) < 1.5) { s.scrollTop = inner; inner = null; } }
    if (Math.abs(scrollY - y) > 0.6) scrollTo({ top: y, behavior: 'instant' });
    world.setPanel(covered());
  }
  function moveHat() {
    if (!hat || !links.length) return; const p = clamp(world.state.x / world.SPACING, 0, 9), k = Math.max(0, p - 1), i = Math.min(8, Math.floor(k)), a = links[i], b = links[Math.min(8, i + 1)];
    const x = (e) => e.offsetLeft + e.offsetWidth / 2, px = p < 1 ? 15 + (x(links[0]) - 15) * p : x(a) + (x(b) - x(a)) * (k - i);
    hat.style.transform = `translateX(${px}px) scaleX(${world.state.dir > 0 ? 1 : -1})`;
  }

  /* gestures. `spent` means this one has already moved a chapter, or began
     inside a long sheet: it takes a fresh one to go on. */
  const atEdge = (d) => {
    if (inset) { const s = stops[at], v = inner === null ? s.scrollTop : inner, max = s.scrollHeight - s.clientHeight; return d > 0 ? v >= max - 2 : v <= 2; }
    const [lo, hi] = range(at); return d > 0 ? goal >= hi - 2 : goal <= lo + 2; };
  function slide(d, r) {
    if (inset) { const s = stops[at]; inner = clamp((inner === null ? s.scrollTop : inner) + d, 0, s.scrollHeight - s.clientHeight); rate = r; idle = 0; return; }
    const [lo, hi] = range(at); goal = clamp(goal + d, lo, hi); rate = r; idle = 0; }
  function push(d, now) {
    const dir = Math.sign(d), size = Math.abs(d); if (!dir) return;
    // a pause (in frames too, as a slow machine delivers one flick in lumps), a change of direction, or a clear shove after the last one has died down
    const fresh = (now - G.t > 170 && frames - G.f > 3) || dir !== G.dir || (G.spent && settled() && size > 24 && size > G.avg * 2.2);
    if (fresh) Object.assign(G, { dir, sum: 0, avg: size, spent: false, edge: settled() ? atEdge(d) && now - G.hit > 400 : true });
    G.t = now; G.f = frames; G.avg = G.avg * 0.8 + size * 0.2; G.sum += size; if (leaping || G.spent) return;
    if (leg) {                                              // on the road: only turning back is heard
      if (G.sum > 30 && dir !== Math.sign(leg.x1 - world.state.x)) { G.spent = true; step(dir); } return;
    }
    if (!G.edge) { slide(d, 16); if (atEdge(d)) G.hit = now; return; }   // (a beat at the end of a long sheet, so that reading never tips over into walking)
    if (G.sum > 30) { G.spent = true; step(dir); }
  }
  function onWheel(e) {
    if (!running || e.ctrlKey) return; if (e.cancelable) e.preventDefault();
    push(e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1), e.timeStamp);
  }
  /* touch. The first move settles what a swipe is: reading (left to the device
     from then on) or, begun where the sheet has no more to give, walking. The
     page gives a little under the finger, and springs back if it is let go. */
  let touch = null, glide = 0;                              // glide: when the sheet last moved by itself
  function onTouchStart(e) {
    inner = null; if (!running || e.touches.length > 1) { touch = null; return; }
    const c = e.touches[0], quiet = settled() && e.timeStamp - glide > 120;
    touch = { y: c.clientY, x: c.clientX, last: c.clientY, t0: e.timeStamp, mode: settled() ? '' : 'road', up: quiet && atEdge(-1), down: quiet && atEdge(1) };
  }
  function onTouchMove(e) {
    if (!running || !touch || e.touches.length > 1) { if (touch) letGo(); return; }
    const c = e.touches[0], all = touch.y - c.clientY, dir = Math.sign(all); touch.last = c.clientY;
    if (!touch.mode) { if (!dir) return; touch.mode = (dir > 0 ? touch.down : touch.up) ? 'edge' : 'read'; }
    if (touch.mode === 'read') return; if (e.cancelable) e.preventDefault(); if (touch.mode === 'done' || leaping) return;
    const go = Math.abs(all) > 56 && Math.abs(all) > Math.abs(touch.x - c.clientX);
    if (touch.mode === 'road') { if (go && leg && dir !== Math.sign(leg.x1 - world.state.x)) { touch.mode = 'done'; step(dir); } return; }
    if (go && step(dir)) { touch.mode = 'done'; return; }
    goal = range(at)[0] + 60 * (1 - Math.exp(-Math.abs(all) / 110)) * dir; rate = 30; idle = 0;
  }
  function letGo() { if (touch.mode === 'edge') { goal = range(at)[0]; rate = 12; idle = 0; } touch = null; }
  function onTouchEnd(e) {
    if (!touch) return; const all = touch.y - touch.last, dir = Math.sign(all);
    if (touch.mode === 'edge' && Math.abs(all) > 14 && e.timeStamp - touch.t0 < 250) step(dir);   // a short, quick flick counts too
    letGo();
  }
  function onKey(e) {
    if (!running || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const onButton = e.key === ' ' && e.target.closest && e.target.closest('summary, button, a'), page = innerHeight * 0.8; if (onButton) return;
    const k = { ArrowDown: [1, 90], ArrowUp: [-1, 90], PageDown: [1, page], PageUp: [-1, page], ' ': [e.shiftKey ? -1 : 1, page], ArrowRight: [1, 0], ArrowLeft: [-1, 0], Home: [0, 0], End: [0, 9] }[e.key];
    if (!k) return; e.preventDefault(); if (leaping) return;
    if (!k[0]) { if (!e.repeat) leapTo(k[1]); return; }
    if (leg) { if (!e.repeat && k[0] !== Math.sign(leg.x1 - world.state.x)) step(k[0]); return; }
    if (k[1] && !atEdge(k[0])) slide(k[0] * k[1], 12); else if (!e.repeat) step(k[0]);
  }

  let last = 0, idle = 0, running = false, odd = false, spare = 0, frames = 0;
  function loop(t) {
    if (!running) return; requestAnimationFrame(loop); frames++;
    const ms = Math.min(200, t - last); last = t;
    if (reduced.matches) {                                  // no walking animation: cut straight to each chapter
      follow(ms / 1000); if (idle++ < 3) { world.jump(at * world.SPACING); world.setPanel(1); world.cam.pan = null; world.frame(0); moveHat(); } return;
    }
    // walking: every frame. Standing: every other one is plenty for fire and breath
    odd = !odd; if (idle > 30 && odd) { spare = ms; return; }
    let left = Math.min(0.2, (ms + spare) / 1000); const dt = left; while (left > 0.034) { world.frame(0.033, true); left -= 0.033; }   // slow machines keep real time
    const busy = world.frame(left); follow(dt); if (!spare && !leaping) world.pace(ms); spare = 0; idle = busy || leg || goal !== y ? 0 : idle + 1; moveHat();
  }
  const start = () => { if (running || !world || document.hidden) return; running = true; html.classList.add('rails'); idle = 0; last = performance.now(); requestAnimationFrame(loop); };
  const stop = () => { running = false; html.classList.remove('rails'); };

  function begin() {
    stops = [...road.querySelectorAll('.stop')]; links = [...way.querySelectorAll('a')]; hat = way.querySelector('i');
    const named = () => { let id = ''; try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) {} return Math.max(0, stops.findIndex((s) => s.id === (alias[id] || id))); };
    try { history.scrollRestoration = 'manual'; } catch (e) {}
    try { world = window.WalkingWorld(document.getElementById('world'), { reduced: reduced.matches }); } catch (err) { console.warn('No 3D here:', err); html.classList.add('no-world'); document.getElementById('hint').textContent = 'This browser can’t draw the 3D world, but the whole CV is below.'; }
    window.world = world; if (!world) { const k = named(); if (k) stops[k].scrollIntoView(); return; }

    links.forEach((a, k) => a.addEventListener('click', (e) => { if (!running) return; e.preventDefault(); leapTo(k + 1); }));
    addEventListener('wheel', onWheel, { passive: false }); addEventListener('touchstart', onTouchStart, { passive: true }); addEventListener('touchmove', onTouchMove, { passive: false }); addEventListener('touchend', onTouchEnd); addEventListener('touchcancel', () => { if (touch) letGo(); });
    road.addEventListener('scroll', () => { glide = performance.now(); }, { passive: true, capture: true });
    addEventListener('keydown', onKey); addEventListener('hashchange', () => leapTo(named()));
    road.addEventListener('focusin', (e) => { const k = stops.indexOf(e.target.closest('.stop')); if (!running || leaping || k < 0 || k === at) return; if (Math.abs(k - at) === 1) step(k - at); else leapTo(k); });
    //  a new window size keeps the chapter; opening an entry only keeps the sheet in reach
    const shape = () => { const on = narrow() || coarse; if (on !== inset) { inset = on; inner = null; html.classList.toggle('inset', on); } };
    const fit = () => { shape(); world.resize(); idle = 0; if (leaping) return; const [lo] = range(at); if (leg) leg.y1 = lo; else setY(lo); };
    const grown = () => { idle = 0; if (!settled()) { if (leg) leg.y1 = range(at)[0]; return; } const [lo, hi] = range(at), r = stops[at].firstElementChild.getBoundingClientRect(); if (inset || hi > lo || r.top < 0 || r.bottom > innerHeight) { goal = clamp(goal, lo, hi); rate = 9; } };
    let size = innerWidth + 'x' + innerHeight, wide = innerWidth;
    addEventListener('resize', () => { const s = innerWidth + 'x' + innerHeight; if (s === size) return; size = s; if (coarse && wide === innerWidth) { grown(); return; } wide = innerWidth; fit(); });   // (a phone's address bar only changes the height)
    addEventListener('pageshow', () => { world.resize(); start(); });
    new ResizeObserver(grown).observe(road);
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
    if (matchMedia('(pointer: fine)').matches) addEventListener('pointermove', (e) => world.look((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1), { passive: true });
    shape(); at = named(); mark(at); world.jump(at * world.SPACING); setY(range(at)[0]); world.setPanel(covered());
    if (document.fonts) document.fonts.ready.then(() => { if (settled() && goal === y) setY(range(at)[0]); });
    const c = document.getElementById('world'); c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); html.classList.remove('inset'); inset = false; }); c.addEventListener('webglcontextrestored', () => { shape(); start(); });
    if (!/[?&]still\b/.test(location.search)) start();
  }
  const coarse = matchMedia('(pointer: coarse)').matches;

  document.querySelectorAll('[data-plain]').forEach((a) => { a.href = PAGE; }); fixLinks(document.querySelector('.title-sheet'));
  fetch(CV).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }).then((t) => { build(new DOMParser().parseFromString(t, 'text/html')); begin(); })
    .catch((err) => { console.error(err); document.getElementById('hint').innerHTML = 'The chapters could not be loaded. <a href="' + CV + '">Read the CV as a page</a>.'; });
})();
