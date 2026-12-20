// ---- ILLUMINATE ------------------------------------------------------------
//  The finishing layer's motion (styles in illuminate.css). Loaded last, after
//  chamber.js, and touches nothing the other scripts own:
//
//    · the scroll    its linework is engraved in as it unrolls; bubbles rise
//                    in the Vessel; the metals are lit in turn; the stars
//                    twinkle
//    · the chapters  entries soak in like ink as they scroll into view, their
//                    rules engraved left to right; the illuminated initial
//                    catches the light when a chapter opens
//
//  With reduced motion none of it runs and nothing is hidden. Without the
//  script the page is exactly as before, plus the static restyle in the CSS.
(function () {
  const root = document.documentElement;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.classList.add('il-on');

  const SVGNS = 'http://www.w3.org/2000/svg';

  // == THE SCROLL ==============================================================
  const glass = document.querySelector('.vessel-glass');

  //  the planetary metals and stars take their place in the round
  document.querySelectorAll('.vessel-glass .pg').forEach((g, k) => {
    const rim = g.querySelector('.pg-rim');
    if (rim) rim.style.setProperty('--k', k);
  });
  document.querySelectorAll('.vessel-glass .st').forEach((s, k) => s.style.setProperty('--k', k));

  //  bubbles, inside the bulb's clip, rising from the floor to the surface
  const bulb = glass && glass.querySelector('g[clip-path]');
  if (bulb) {
    const rnd = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < 11; i++) {
      const c = document.createElementNS(SVGNS, 'circle');
      const cy = rnd(1290, 1335);
      c.setAttribute('class', 'il-bubble');
      c.setAttribute('cx', rnd(300, 900).toFixed(1));
      c.setAttribute('cy', cy.toFixed(1));
      c.setAttribute('r', rnd(3.5, 10).toFixed(1));
      c.style.setProperty('--rise', (cy - 1004).toFixed(0) + 'px');
      c.style.setProperty('--sway', rnd(-14, 14).toFixed(1) + 'px');
      c.style.setProperty('--dur', rnd(5.5, 10).toFixed(2) + 's');
      c.style.setProperty('--delay', (-rnd(0, 10)).toFixed(2) + 's');
      bulb.appendChild(c);
    }
  }

  //  The engraving. Each line is cut in with the burin: its stroke is dashed
  //  to its own length and the dash is drawn out. Order: the plate's border,
  //  the lettered ring, the glass, the chain of roundels, the metals' signs.
  const PASSES = [
    ['.plate-corner .pc-line, .plate-corner .pc-curl', 0, 1100],
    ['.vessel-glass .vr-line', 150, 1700],
    ['.vessel-glass .vg-body, .vessel-glass .vg-body-2', 300, 2000],
    ['.vessel-glass .vg-surface, .vessel-glass .vg-shine', 1100, 900],
    ['.wheel-lines .wl-ring, .wheel-lines .wl-chain line', 600, 1400],
    ['.vessel-glass .pg-sym path, .vessel-glass .pg-sym circle:not(.gf)', 900, 1000],
  ];
  function engrave() {
    PASSES.forEach(([sel, delay, duration]) => {
      document.querySelectorAll(sel).forEach((el, i) => {
        if (!el.getTotalLength) return;
        let len;
        try { len = el.getTotalLength(); } catch (e) { return; }
        if (!len) return;
        el.style.strokeDasharray = len + ' ' + len;
        const a = el.animate(
          [{ strokeDashoffset: len }, { strokeDashoffset: 0 }],
          { duration, delay: delay + i * 70, easing: 'cubic-bezier(.45, .05, .25, 1)', fill: 'backwards' });
        const clear = () => { el.style.strokeDasharray = ''; };
        a.finished.then(clear, clear);
      });
    });
    //  the lettering on the ring is written in after its rules
    document.querySelectorAll('.vessel-glass .vr-text').forEach((t, i) => {
      t.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1400, delay: 900 + i * 300, easing: 'ease-out', fill: 'backwards' });
    });
  }
  //  in step with the unrolling (unroll.js), or straight away if the scroll is
  //  already open and showing
  if (root.classList.contains('rolled')) {
    if (root.classList.contains('unrolling')) engrave();
    else {
      const mo = new MutationObserver(() => {
        if (root.classList.contains('unrolling') || !root.classList.contains('rolled')) { mo.disconnect(); engrave(); }
      });
      mo.observe(root, { attributes: true, attributeFilter: ['class'] });
    }
  }

  // == THE CHAPTERS ============================================================
  const chamber = document.getElementById('chamber');
  if (!chamber || !root.classList.contains('chamber-on')) return;

  //  What soaks in: each entry, each group of the toolbox, quotes, plates and
  //  the heads of the sub-sections. Not the blocks chamber.js itself raises
  //  (the direct children of a section's container), which it animates.
  const SEL = [
    '.card', '.tools-group', '.pull-quote', '.sub-head', '.llm-headline', '.llm-prompts',
    '.llm-models', '.llm-grammar', '.pipe', '.stats .stat', 'section.ch-sub .section-head',
  ].map((s) => '.chamber ' + s).join(', ');
  const isPiece = (el) => {
    const p = el.parentElement;
    return !p || p.matches('.container, .section-head, .about-main, .about-side') || p === chamber;
  };
  const inks = Array.from(document.querySelectorAll(SEL)).filter((el) => !isPiece(el) && !el.closest('.il-ink'));
  inks.forEach((el) => {
    el.classList.add('il-ink');
    el.querySelectorAll('.tools-list li').forEach((li, i) => li.style.setProperty('--il-i', Math.min(i, 16)));
  });

  let openedAt = 0;
  const io = new IntersectionObserver((entries) => {
    const now = performance.now();
    //  while a chapter is still rising, its first entries wait their turn
    const base = now - openedAt < 900 ? 0.5 : 0;
    entries.filter((e) => e.isIntersecting)
      .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      .forEach((e, i) => {
        e.target.style.setProperty('--il-d', (base + Math.min(i, 6) * 0.09).toFixed(2) + 's');
        e.target.classList.add('il-in');
        io.unobserve(e.target);
      });
  }, { root: chamber, rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  inks.forEach((el) => io.observe(el));

  //  A chapter opened again soaks in again: whatever is in a hidden section
  //  is put back to dry.
  addEventListener('chamber:open', () => {
    openedAt = performance.now();
    inks.forEach((el) => {
      const sec = el.closest('section');
      if (sec && sec.hidden && el.classList.contains('il-in')) {
        el.classList.remove('il-in');
        el.style.removeProperty('--il-d');
        io.observe(el);
      }
    });
    setTimeout(glint, 1000);
  });

  //  The illuminated initial catches the light. ::first-letter can't be
  //  animated, so a small sweep of light is laid over the letter's box.
  const INITIALS = '.chamber > section:not(.ch-sub) .section-head p:not(.sec-sub), .about-main > p.lede, .contact-final .lede';
  function glint() {
    const p = Array.from(document.querySelectorAll(INITIALS)).find((el) => {
      if (!el.getClientRects().length) return false;
      if (el.matches('.section-head p') && el !== el.parentElement.querySelector('p:not(.sec-sub)')) return false;
      return true;
    });
    if (!p) return;
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (/\S/.test(n.data) ? 1 : 3) });
    const t = walker.nextNode();
    if (!t) return;
    const at = t.data.search(/\S/);
    const r = document.createRange();
    r.setStart(t, at); r.setEnd(t, at + 1);
    const box = r.getBoundingClientRect();
    if (!box.width) return;
    if (getComputedStyle(p).position === 'static') p.style.position = 'relative';
    const pb = p.getBoundingClientRect();
    //  the letter's box plus the padding of its lapis ground
    const fs = parseFloat(getComputedStyle(p, '::first-letter').fontSize) || box.height;
    const padX = fs * 0.16, padY = fs * 0.12;
    const g = document.createElement('span');
    g.className = 'il-glint';
    g.setAttribute('aria-hidden', 'true');
    Object.assign(g.style, {
      left: (box.left - pb.left - padX) + 'px', top: (box.top - pb.top - padY) + 'px',
      width: (box.width + padX * 2) + 'px', height: (box.height + padY * 2) + 'px',
    });
    p.appendChild(g);
    requestAnimationFrame(() => g.classList.add('go'));
    setTimeout(() => g.remove(), 1900);
  }
  //  a chapter opened straight from the address
  if (chamber.querySelector('section[data-ch]:not([hidden])') && root.classList.contains('chamber-open')) {
    openedAt = performance.now();
    setTimeout(glint, 1000);
  }
})();
