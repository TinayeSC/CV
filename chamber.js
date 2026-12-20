// ---- THE CHAMBER --------------------------------------------------------
//  One chapter at a time, full screen, on a parchment page beside its scene.
//
//    Chamber.open(id, originEl?, opts?)   id: 'about' … 'contact' (the
//                                          sections' data-ch), or a section id
//                                          such as 'Projects'
//    Chamber.close()
//    Chamber.current                       the open chapter's id, or null
//    Chamber.chapters                      [{ id, title, n }] in order
//
//  originEl is what was clicked. The black grows out of its box as a circle
//  (so a round picture can open into the dark), and focus goes back to it on
//  close. opts.from = 'fade' instead fades the black in over the whole screen
//  after a short linger (the painting uses this, so the lit object stays a
//  moment). Without originEl it fades.
//
//  opts.focus: the element to give focus back to on close, when it is not
//  originEl itself (originEl must be focusable otherwise).
//
//  It looks after the browser history (an open chapter is one entry, so the
//  phone's back gesture closes it), Escape, ‹ Back, deep links (#Projects),
//  and the previous / next chapter links at the foot.
//
//  Events on window: 'chamber:open' and 'chamber:close', detail { id, originEl }.
//  Pages that trigger it decide everything about how their pictures look.
//
//  Animation is Motion, loaded from the CDN. Until it arrives, if it never
//  does, or with reduced motion, every change is instant.
(function () {
  const root = document.documentElement;
  const chamber = document.getElementById('chamber');
  if (!chamber) return;

  const ORDER = ['about', 'building', 'projects', 'education', 'events', 'work', 'toolbox', 'library', 'contact'];
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  let M = null;
  import('https://cdn.jsdelivr.net/npm/motion@14.14.0/+esm').then((m) => { M = m; }).catch(() => {});

  const CH = ORDER
    .map((id) => ({ id, secs: Array.from(chamber.querySelectorAll('section[data-ch="' + id + '"]')) }))
    .filter((c) => c.secs.length);
  CH.forEach((c, i) => {
    c.i = i;
    const h = c.secs[0].querySelector('h2');
    c.title = (c.secs[0].dataset.title || (h && h.textContent) || c.id).trim();
    c.secs.forEach((s, k) => s.classList.toggle('ch-sub', k > 0));
  });
  const byId = (id) => {
    if (!id) return null;
    const k = CH.find((c) => c.id === id);
    if (k) return k;
    const el = document.getElementById(id);
    const sec = el && el.closest('section[data-ch]');
    return (sec && CH.find((c) => c.id === sec.dataset.ch)) || null;
  };

  //  The page keeps its own place: a chapter is a layer over the front page,
  //  so going back never needs the window's scroll put back. Left to the
  //  browser, Safari waits on Back to restore it, while the page is still
  //  locked (html.chamber-open has overflow: hidden), and can show a blank
  //  view for seconds before it gives up (seen with the Mac trackpad swipe).
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  root.classList.add('chamber-on');
  //  chapters animate in here, so the page-wide scroll reveal leaves them alone
  chamber.querySelectorAll('.reveal').forEach((el) => el.classList.remove('reveal'));

  // -- furniture ------------------------------------------------------------
  const black = document.createElement('div');
  black.className = 'blackout';
  black.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(black, chamber);

  //  A bar fixed over the text column: ‹ Back, and which chapter this is.
  const bar = document.createElement('div');
  bar.className = 'chamber-bar';
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'chamber-back';
  back.innerHTML = '<span aria-hidden="true">‹</span> Back';
  back.setAttribute('aria-label', 'Back to the scroll');
  const where = document.createElement('p');
  where.className = 'chamber-where';
  bar.append(back, where);
  chamber.insertBefore(bar, chamber.firstChild);

  const foot = document.createElement('nav');
  foot.className = 'chamber-foot';
  foot.setAttribute('aria-label', 'Chapters');
  const prevA = document.createElement('a');
  const nextA = document.createElement('a');
  const homeA = document.createElement('a');
  prevA.className = 'cf-prev'; nextA.className = 'cf-next'; homeA.className = 'cf-home';
  homeA.href = '#';
  homeA.innerHTML = '<small>❦</small><b>Back to the scroll</b>';
  foot.append(prevA, homeA, nextA);
  chamber.appendChild(foot);
  const label = (a, k, dir) => {
    a.hidden = !k;
    if (!k) return;
    a.href = '#' + k.secs[0].id;
    a.innerHTML = '<small></small><b></b>';
    a.querySelector('small').textContent = (dir < 0 ? '‹ ' : '') + ROMAN[k.i] + (dir > 0 ? ' ›' : '');
    a.querySelector('b').textContent = k.title;
  };

  chamber.setAttribute('role', 'dialog');
  chamber.setAttribute('aria-modal', 'true');
  chamber.setAttribute('aria-hidden', 'true');
  chamber.tabIndex = -1;

  // -- animation helpers -----------------------------------------------------
  //  Motion when it has loaded; otherwise the browser's own animations, so
  //  nothing waits on the CDN. Only reduced motion makes every change instant.
  const motionOK = () => !reduce.matches;
  let running = [];
  function stopAll() { running.forEach((a) => { try { a.stop ? a.stop() : a.cancel(); } catch (e) {} }); running = []; }
  const list = (el) => (el instanceof Element ? [el] : Array.from(el));
  const EASE = { easeIn: 'ease-in', easeOut: 'ease-out', easeInOut: 'ease-in-out', linear: 'linear' };
  const css = (e) => (Array.isArray(e) ? 'cubic-bezier(' + e.join(',') + ')' : EASE[e] || 'cubic-bezier(.2,.7,.1,1)');
  const stagger = (step, o) => (M ? M.stagger(step, o) : (i) => ((o && o.startDelay) || 0) + i * step);
  const prop = (k, v) => (k === 'y' ? ['transform', v ? 'translateY(' + v + 'px)' : 'none'] : [k, v]);
  function run(el, kf, opt) {
    opt = opt || {};
    if (reduce.matches) {
      list(el).forEach((e) => {
        for (const k in kf) {
          const v = Array.isArray(kf[k]) ? kf[k][kf[k].length - 1] : kf[k];
          if (k === 'opacity') e.style.opacity = v;
          else if (k === 'y') e.style.transform = v ? 'translateY(' + v + 'px)' : '';
          else if (k === 'clipPath') e.style.clipPath = v;
        }
      });
      return Promise.resolve();
    }
    if (M) {
      const a = M.animate(el, kf, opt);
      running.push(a);
      return a.finished || a;
    }
    const els = list(el);
    return Promise.all(els.map((e, i) => {
      const n = Math.max(2, ...Object.values(kf).map((v) => (Array.isArray(v) ? v.length : 1)));
      const frames = [];
      for (let j = 0; j < n; j++) {
        const f = {};
        for (const k in kf) {
          const v = Array.isArray(kf[k]) ? kf[k] : [null, kf[k]];
          let x = v[Math.min(j, v.length - 1)];
          if (x == null) x = k === 'y' ? 0 : getComputedStyle(e)[k];
          const [pk, pv] = prop(k, x);
          f[pk] = pv;
        }
        frames.push(f);
      }
      const delay = typeof opt.delay === 'function' ? opt.delay(i, els.length) : (opt.delay || 0);
      const a = e.animate(frames, { duration: (opt.visualDuration || opt.duration || 0.5) * 1000, delay: delay * 1000, easing: css(opt.ease), fill: 'both' });
      running.push(a);
      return a.finished.then(() => {
        const last = frames[frames.length - 1];
        for (const k in last) e.style[k] = last[k] === 'none' ? '' : last[k];
        a.cancel();
      }, () => {});
    }));
  }
  const BLACK_IN = { duration: 0.55, ease: [0.4, 0, 0.2, 1] };
  const BLACK_OUT = { duration: 0.7, ease: [0.22, 0.61, 0.2, 1] };
  const GROW = { duration: 0.75, ease: [0.65, 0, 0.25, 1] };
  const SHRINK = { duration: 0.6, ease: [0.5, 0, 0.75, 0] };
  const RISE = { type: 'spring', visualDuration: 0.6, bounce: 0 };

  //  The circle the black grows from: the origin's box, as a circle centred on
  //  it, and the circle that covers the whole window from the same centre.
  function circles(el) {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const r0 = Math.max(4, Math.min(r.width, r.height) / 2);
    const r1 = Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy)) + 2;
    const at = ' at ' + cx.toFixed(1) + 'px ' + cy.toFixed(1) + 'px)';
    return ['circle(' + r0.toFixed(1) + 'px' + at, 'circle(' + r1.toFixed(1) + 'px' + at];
  }
  const onScreen = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };

  //  What rises, in order: relic, number, title, subtitle, then the body a
  //  block at a time. Long chapters stop staggering after a dozen.
  function pieces(c) {
    const out = [];
    c.secs.forEach((sec) => {
      const box = sec.querySelector(':scope > .container') || sec;
      Array.from(box.children).forEach((el) => {
        if (el.classList.contains('section-head') || el.classList.contains('about-main') || el.classList.contains('about-side')) out.push(...Array.from(el.children));
        else out.push(el);
      });
    });
    return out.filter((el) => el.getClientRects().length);
  }

  function show(c) {
    CH.forEach((k) => k.secs.forEach((s) => { s.hidden = k !== c; }));
    label(prevA, CH[c.i - 1], -1);
    label(nextA, CH[c.i + 1], 1);
    where.textContent = '';
    const n = document.createElement('small'); n.textContent = ROMAN[c.i];
    where.append(n, ' ' + c.title);
    chamber.scrollTop = 0;
    chamber.dataset.ch = c.id;
    //  which side of the room the text is set on (see scenes.js)
    if (S() && Scenes.has(c.id)) chamber.dataset.side = Scenes.side(c.id);
    else delete chamber.dataset.side;
  }
  //  The rooms behind the chapters (scenes.js). Without them: the black.
  const S = () => window.Scenes && !chamber.dataset.noScenes;
  const scened = (c) => S() && Scenes.has(c.id);

  function rise(c) {
    const els = pieces(c);
    const head = els.slice(0, 12), rest = els.slice(12);
    const ps = [];
    if (motionOK()) {
      //  The chapter's title is written in, left to right, like ink from a quill.
      const h2 = scened(c) && c.secs[0].querySelector('.section-head h2, .contact-final h2');
      if (h2) ps.push(run(h2, { clipPath: ['inset(-12% 100% -24% 0)', 'inset(-12% 0% -24% 0)'] }, { duration: 1.15, ease: [0.45, 0, 0.15, 1], delay: 0.2 })
        .then(() => { h2.style.clipPath = ''; }));
      ps.push(run(head, { opacity: [0, 1], y: [18, 0] }, { ...RISE, delay: stagger(0.055, { startDelay: 0.08 }) }));
      if (rest.length) ps.push(run(rest, { opacity: [0, 1], y: [18, 0] }, { ...RISE, delay: 0.08 + 11 * 0.055 }));
      ps.push(run([bar, foot], { opacity: [0, 1] }, { duration: 0.4, delay: 0.2 }));
    } else {
      els.concat([bar, foot]).forEach((e) => { e.style.opacity = ''; e.style.transform = ''; });
    }
    return Promise.all(ps).then(() => {
      els.forEach((e) => { e.style.transform = ''; });
      dispatchEvent(new Event('resize'));        // components inside measure themselves on resize
    });
  }

  // -- open / switch / close -------------------------------------------------
  let cur = null, origin = null, fadeOnly = false, focusEl = null, busy = null;
  const emit = (name, c) => dispatchEvent(new CustomEvent(name, { detail: { id: c && c.id, originEl: origin } }));

  function open(id, originEl, opts) {
    const c = byId(id);
    if (!c) return Promise.resolve(false);
    opts = opts || {};
    const switching = !!cur;
    if (opts.how !== 'pop' && opts.how !== 'load') {
      const url = '#' + c.secs[0].id;
      if (switching) history.replaceState({ ch: c.id, pushed: !!(history.state && history.state.pushed) }, '', url);
      else history.pushState({ ch: c.id, pushed: true }, '', url);
    }
    if (!switching) {
      origin = originEl || null;
      fadeOnly = opts.from === 'fade';
      focusEl = opts.focus || origin;
    }
    cur = c;
    stopAll();
    const token = busy = {};
    emit('chamber:open', c);

    if (switching) {
      //  what is there leaves; the next room fades up behind (or the black
      //  stays), and the next chapter rises
      const shown = CH.find((k) => !k.secs[0].hidden) || c;
      const roomTo = scened(c) ? Scenes.swap(c.id) : null;
      return run(pieces(shown).concat([bar, foot]), { opacity: 0 }, { duration: 0.22, ease: 'easeIn' }).then(() => {
        if (busy !== token) return;
        show(c);
        pieces(c).forEach((e) => { e.style.opacity = '0'; });
        chamber.focus({ preventScroll: true });
        return rise(c);
      });
    }

    root.classList.add('chamber-open');
    //  Lay the chapter out now, while it is still invisible: the first layout
    //  of a long chapter costs main thread, and the opening runs on the compositor.
    show(c);
    pieces(c).forEach((e) => { e.style.opacity = '0'; });

    if (scened(c)) {
      //  The medallion opens onto its room; the room lives a moment; the lamps
      //  go down on the text side as the chapter rises there.
      const fromWheel = origin && !fadeOnly && onScreen(origin) ? origin : null;
      const instant = opts.how === 'load' || reduce.matches;
      return Scenes.enter(c.id, fromWheel, { fade: !fromWheel }).then(() => {
        if (busy !== token) return;
        return new Promise((res) => setTimeout(res, instant ? 0 : (fromWheel ? 60 : 120)));
      }).then(() => {
        if (busy !== token) return;
        chamber.setAttribute('aria-hidden', 'false');
        chamber.classList.add('is-open');
        chamber.focus({ preventScroll: true });
        Scenes.lampsDown();
        return new Promise((res) => setTimeout(res, instant ? 0 : 260)).then(() => busy === token && rise(c));
      });
    }
    black.style.visibility = 'visible';

    const grow = origin && !fadeOnly && onScreen(origin);
    let arrive;
    if (grow) {
      const [c0, c1] = circles(origin);
      black.style.opacity = '1';
      arrive = run(black, { clipPath: [c0, c1] }, GROW);
    } else {
      black.style.clipPath = '';
      const linger = opts.how === 'load' || reduce.matches ? 0 : (opts.linger != null ? opts.linger : 0.28);
      arrive = run(black, { opacity: [parseFloat(getComputedStyle(black).opacity) || 0, 1] }, { ...BLACK_IN, delay: linger });
    }
    return arrive.then(() => {
      if (busy !== token) return;
      black.style.clipPath = '';
      chamber.setAttribute('aria-hidden', 'false');
      chamber.classList.add('is-open');
      chamber.focus({ preventScroll: true });
      return rise(c);
    });
  }

  function close(opts) {
    if (!cur) return Promise.resolve();
    opts = opts || {};
    //  If we put the chapter on the history, step back over it and let
    //  popstate bring us here again; arrived by deep link, just clean up.
    if (opts.how !== 'pop') {
      if (history.state && history.state.ch && history.state.pushed) { history.back(); return Promise.resolve(); }
      history.replaceState(null, '', location.pathname + location.search);
    }
    const c = cur, from = fadeOnly ? null : origin, back2 = focusEl;
    cur = null;
    stopAll();
    const token = busy = {};
    return run(pieces(c).concat([bar, foot]), { opacity: 0 }, { duration: 0.2, ease: 'easeIn' }).then(() => {
      if (busy !== token) return;
      chamber.classList.remove('is-open');
      chamber.setAttribute('aria-hidden', 'true');
      root.classList.remove('chamber-open');
      emit('chamber:close', c);
      if (back2 && back2.isConnected) back2.focus({ preventScroll: true });
      if (S() && Scenes.has(c.id)) {
        return Scenes.leave(from && onScreen(from) ? from : null).then(() => {
          if (busy !== token) return;
          origin = null; focusEl = null;
        });
      }
      const shrink = from && onScreen(from);
      let leave;
      if (shrink) {
        const [c0, c1] = circles(from);
        leave = run(black, { clipPath: [c1, c0], opacity: [1, 1, 0] }, { ...SHRINK, opacity: { duration: SHRINK.duration, times: [0, 0.75, 1] } });
      } else leave = run(black, { opacity: 0 }, BLACK_OUT);
      return leave.then(() => {
        if (busy !== token) return;
        black.style.visibility = 'hidden';
        black.style.clipPath = '';
        black.style.opacity = '0';
        origin = null; focusEl = null;
      });
    });
  }

  addEventListener('popstate', (e) => {
    const st = e.state;
    const k = st && st.ch && byId(st.ch);
    if (k) { if (k !== cur) open(k.id, origin, { how: 'pop' }); }
    else if (!chapterOfHash() && cur) close({ how: 'pop' });
  });
  back.addEventListener('click', () => close());
  //  A long chapter: the room keeps darkening as you read down it.
  let dimRaf = 0;
  chamber.addEventListener('scroll', () => {
    if (dimRaf || !cur || !S()) return;
    dimRaf = requestAnimationFrame(() => {
      dimRaf = 0;
      Scenes.dim(chamber.scrollTop / Math.max(600, innerHeight * 1.1));
    });
  }, { passive: true });
  foot.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a || !cur) return;
    e.preventDefault();
    if (a === homeA) { close(); return; }
    const k = CH[cur.i + (a === prevA ? -1 : 1)];
    if (k) open(k.id);
  });
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || !cur) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  });

  function chapterOfHash() {
    if (location.hash.length < 2) return null;
    let id = '';
    try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) {}
    const el = id && document.getElementById(id);
    const sec = el && el.closest('section[data-ch]');
    return (sec && CH.find((k) => k.id === sec.dataset.ch)) || null;
  }
  function fromHash(how) {
    const c = chapterOfHash();
    if (!c) return false;
    if (cur === c) return true;
    history.replaceState({ ch: c.id }, '', location.hash);
    open(c.id, null, { how });
    return true;
  }
  addEventListener('hashchange', () => fromHash('pop'));
  //  deep links open once the page's own scripts have run
  //  The browser also jumps to the #anchor itself, inside the chapter's own
  //  scroll, once the page has loaded; the chapter should open at its top.
  const deep = () => {
    if (!fromHash('load')) return;
    //  (a link to a later part of a chapter, #Blog in Reading & Writing, lands on that part)
    let target = null;
    try { target = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (e) {}
    const sec = target && target.closest('section[data-ch]');
    const top = () => {
      if (!cur) return;
      chamber.scrollTop = sec && sec !== cur.secs[0] ? Math.max(0, sec.offsetTop - innerHeight * 0.12) : 0;
    };
    requestAnimationFrame(top);
    addEventListener('load', () => { top(); setTimeout(top, 60); }, { once: true });
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', deep); else deep();
  addEventListener('load', () => requestAnimationFrame(() => dispatchEvent(new Event('resize'))));

  window.Chamber = {
    open: (id, originEl, opts) => open(id, originEl, opts),
    close: () => close(),
    get current() { return cur ? cur.id : null; },
    chapters: CH.map((c) => ({ id: c.id, title: c.title, n: ROMAN[c.i] }))
  };
})();
