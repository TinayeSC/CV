// ---- THE SCENES ----------------------------------------------------------
//  Each chapter opens as a page laid over the front page: the text on one
//  half, and on the other a plate showing the chapter's painting, alive
//  (flames, embers, motes). The paintings are roundels on parchment
//  (Photos/wheel/<id>-wide.webp); a plate shows only what is inside the ring,
//  so no circle shows, except About, which keeps its roundel whole.
//
//    Scenes.has(id)        is there a scene for this chapter
//    Scenes.side(id)       'l' | 'r' | 'b' — where the text goes ('b': phones,
//                          the plate across the top)
//    Scenes.enter(id)      → promise, resolves as the plate starts to open
//    Scenes.swap(id)       → promise, the next chapter's picture
//    Scenes.leave()        → promise, the plate shuts and the page lifts
//    Scenes.dim(p)         the plate fades a little as a long chapter scrolls
//
//  Everything that moves is opacity / transform / clip-path, or a small
//  canvas of particles. Nothing runs while no scene is shown or the tab is
//  hidden. With reduced motion the page simply appears, still.
(function () {
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 760px), (max-aspect-ratio: 1/1)');
  let M = null;
  import('https://cdn.jsdelivr.net/npm/motion@14.14.0/+esm').then((m) => { M = m; }).catch(() => {});
  const motionOK = () => M && !reduce.matches;

  // -- the rooms -------------------------------------------------------------
  //  focus: the point of the painting (in % of the wide image) that stays in
  //  view on the lit side. side: where the chapter's text is set. at: how far
  //  in from the outer edge the focus sits (default .3 of the window).
  //  Effects are placed in % of the wide image, so they ride with it.
  const W = 1920, H = 1080, SQ0 = 420 / 1920, SQW = 1080 / 1920;
  const ROOMS = {
    about: {
      side: 'r', focus: [50, 46],
      flames: [[8.3, 40.5, 1], [13.6, 46.5, .8], [26.6, 48.5, .9], [69.1, 11, .8], [72.6, 11.6, .7], [71, 43.5, .8]],
      glows: [[35, 40, 7, 'rgba(110, 255, 190, .55)', 'phial']],
      smoke: [[35, 29]]
    },
    building: {
      side: 'r', focus: [54, 55],
      glows: [[52, 72, 11, 'rgba(255, 120, 40, .7)', 'fire'], [17, 60, 10, 'rgba(255, 140, 50, .55)', 'fire'], [55, 48, 9, 'rgba(255, 150, 60, .5)', 'fire']],
      embers: { x: [50, 61], y: [46, 51], rate: 26 }
    },
    projects: {
      side: 'l', focus: [51, 56],
      drop: [51.15, 74.6, 84.2],
      glows: [[52, 88.5, 7, 'rgba(255, 130, 50, .65)', 'fire']],
      glints: [[45, 28, 14, 32, 7.5]]
    },
    education: {
      side: 'l', focus: [58, 62],
      shaft: [64, 0, 22, 64],
      motes: { x: [54, 86], y: [18, 80], n: 34 }
    },
    events: {
      side: 'l', focus: [53, 42],
      flames: [[66.8, 16.5, 1], [72.4, 13.5, .9], [77.3, 13.5, .95]],
      glints: [[34, 22, 28, 40, 9], [29, 70, 14, 10, 11]]
    },
    work: {
      side: 'l', focus: [60, 62],
      glows: [[80, 82, 9, 'rgba(255, 120, 40, .75)', 'fire'], [17, 50, 9, 'rgba(255, 225, 160, .35)', 'breathe']],
      sparks: { x: [77.5, 82.5], y: [77, 83] }
    },
    toolbox: {
      side: 'r', focus: [42, 62],
      glints: [[11, 56, 27, 22, 8.5], [33, 40, 10, 22, 12.5], [55, 56, 20, 20, 15]]
    },
    library: {
      side: 'l', focus: [52, 56],
      flames: [[36.1, 9.5, 1]],
      motes: { x: [22, 62], y: [4, 62], n: 26 }
    },
    contact: {
      side: 'r', focus: [50, 48], at: .25,
      clouds: [40.2, 18, 28, 60]
    }
  };
  const has = (id) => !!ROOMS[id];
  const sideOf = (id) => (narrow.matches ? 'b' : (ROOMS[id] && ROOMS[id].side) || 'l');
  const src = (id) => {
    //  the plate shows a small part of the picture, so it wants the large copy
    //  on anything bigger than a small phone
    const big = Math.min(2, devicePixelRatio || 1) * Math.max(innerWidth, innerHeight) > 1000;
    return 'Photos/wheel/' + id + (big ? '-wide.webp' : '-wide-1280.webp');
  };

  // -- preloading --------------------------------------------------------------
  const cache = {};
  function load(id) {
    const s = src(id);
    if (cache[s]) return cache[s];
    const img = new Image();
    img.decoding = 'async';
    img.src = s;
    return (cache[s] = img.decode().then(() => img, () => img));
  }
  //  the light versions of every room once the wheel has settled, so a tap on
  //  a phone has its room ready; the full ones on hover or focus
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1200));
  addEventListener('load', () => idle(() => Object.keys(ROOMS).forEach((id) => {
    const i = new Image(); i.decoding = 'async'; i.src = src(id);
  })));
  document.addEventListener('pointerover', (e) => {
    const m = e.target.closest && e.target.closest('.medal');
    if (m && ROOMS[m.dataset.ch]) load(m.dataset.ch);
  }, { passive: true });
  document.addEventListener('focusin', (e) => {
    const m = e.target.closest && e.target.closest('.medal');
    if (m && ROOMS[m.dataset.ch]) load(m.dataset.ch);
  });

  // -- the layer ---------------------------------------------------------------
  //  .sc-paper  the page itself, over the whole window, under the chapter
  //  .sc-frame  the plate: the half of the window the text is not on (the top
  //             of it on a phone), where the room is shown
  //  .sc-seam   the margin rule between the two, ink then vermilion
  const scene = document.createElement('div');
  scene.className = 'scene';
  scene.setAttribute('aria-hidden', 'true');
  scene.innerHTML =
    '<div class="sc-paper"></div>' +
    '<div class="sc-frame"><div class="sc-dim"></div></div>' +
    '<div class="sc-seam"></div>';
  const paper = scene.querySelector('.sc-paper');
  const frame = scene.querySelector('.sc-frame');
  const seam = scene.querySelector('.sc-seam');
  const dimEl = scene.querySelector('.sc-dim');
  const chamberEl = document.getElementById('chamber');
  document.body.insertBefore(scene, chamberEl || null);

  let room = null;          // { id, el, life }
  let running = [];
  const stopAll = () => { running.forEach((a) => { try { a.stop ? a.stop() : a.cancel(); } catch (e) {} }); running = []; };
  //  Motion when it has loaded, else the browser's own animations: the opening
  //  never depends on the CDN. Keyframes are written Motion's way.
  const EASE = { easeIn: 'ease-in', easeOut: 'ease-out', easeInOut: 'ease-in-out', linear: 'linear' };
  const css = (e) => (Array.isArray(e) ? 'cubic-bezier(' + e.join(',') + ')' : EASE[e] || 'cubic-bezier(.2,.7,.1,1)');
  function anim(el, kf, opt) {
    opt = opt || {};
    if (reduce.matches) {
      for (const k in kf) {
        const v = Array.isArray(kf[k]) ? kf[k][kf[k].length - 1] : kf[k];
        if (k === 'opacity') el.style.opacity = v;
        else if (k === 'transform') el.style.transform = v;
        else if (k === 'clipPath') el.style.clipPath = v;
      }
      return Promise.resolve();
    }
    if (M) {
      const a = M.animate(el, kf, opt);
      running.push(a);
      return a.finished || a;
    }
    const frames = [];
    const n = Math.max(...Object.values(kf).map((v) => (Array.isArray(v) ? v.length : 1)));
    for (let i = 0; i < Math.max(2, n); i++) {
      const f = {};
      for (const k in kf) {
        const v = Array.isArray(kf[k]) ? kf[k] : [getComputedStyle(el)[k], kf[k]];
        f[k] = v[Math.min(i, v.length - 1)];
      }
      frames.push(f);
    }
    const dur = opt.visualDuration || opt.duration || 0.5;
    const a = el.animate(frames, { duration: dur * 1000, delay: (opt.delay || 0) * 1000, easing: css(opt.ease), fill: 'both' });
    running.push(a);
    return a.finished.then(() => {
      const last = frames[frames.length - 1];
      for (const k in last) el.style[k] = last[k];
      a.cancel();
    }, () => {});
  }

  //  The plate: which part of the window the room is shown in.
  function plate(side) {
    const vw = innerWidth, vh = innerHeight;
    if (side === 'b') return { x: 0, y: 0, w: vw, h: Math.round(vh * 0.44) };
    const half = Math.round(vw / 2);
    return side === 'l' ? { x: half, y: 0, w: vw - half, h: vh } : { x: 0, y: 0, w: half, h: vh };
  }
  //  Where the picture rests, in the plate's own pixels. Each wide picture is
  //  a roundel on parchment; the plate shows only what is inside its ring (the
  //  largest rectangle of the plate's shape that fits in the painted disc), so
  //  no circle shows. About keeps its roundel: the whole square, set whole in
  //  the plate on the page.
  const INNER = 0.415;       // radius of the painted disc, as a share of the picture's height
  function rest(id) {
    const side = sideOf(id), P = plate(side);
    if (id === 'about') {
      const side2 = Math.min(P.w, P.h) * (side === 'b' ? 0.92 : 0.82);
      const s = side2 / H, w = W * s, h = H * s;
      return { left: (P.w - w) / 2, top: (P.h - h) / 2, w, h, side, P, whole: true };
    }
    const a = P.w / P.h;
    const ch = 2 * INNER * H / Math.sqrt(1 + a * a);
    const s = P.h / ch, w = W * s, h = H * s;
    return { left: (P.w - w) / 2, top: (P.h - h) / 2, w, h, side, P };
  }

  // -- one room --------------------------------------------------------------
  function build(id, img) {
    const r = ROOMS[id], box = rest(id);
    const el = document.createElement('div');
    el.className = 'sc-room';
    el.dataset.room = id;
    el.style.cssText = 'left:' + box.left + 'px;top:' + box.top + 'px;width:' + box.w + 'px;height:' + box.h + 'px;' +
      '--fx:' + r.focus[0] + '%;--fy:' + r.focus[1] + '%';
    const drift = document.createElement('div');
    drift.className = 'sc-drift';
    const pic = document.createElement('img');
    pic.className = 'sc-pic'; pic.alt = ''; pic.decoding = 'async'; pic.src = img.src;
    drift.appendChild(pic);
    const fx = document.createElement('div');
    fx.className = 'sc-fx';
    const at = (x, y) => 'left:' + x + '%;top:' + y + '%;';
    (r.flames || []).forEach(([x, y, k], i) => {
      const f = document.createElement('i'); f.className = 'fx-flame';
      f.style.cssText = at(x, y) + '--k:' + k + ';animation-delay:' + (-i * 0.77) + 's,' + (-i * 1.31) + 's';
      fx.appendChild(f);
    });
    (r.glows || []).forEach(([x, y, d, c, kind], i) => {
      const g = document.createElement('i'); g.className = 'fx-glow fx-' + kind;
      g.style.cssText = at(x, y) + '--d:' + d + ';--c:' + c + ';animation-delay:' + (-i * 0.9) + 's';
      fx.appendChild(g);
    });
    (r.glints || []).forEach(([x, y, w, h, t], i) => {
      const g = document.createElement('i'); g.className = 'fx-glint';
      g.style.cssText = at(x, y) + 'width:' + w + '%;height:' + h + '%;--t:' + t + 's;--dl:' + (1.2 + i * 2.3) + 's';
      fx.appendChild(g);
    });
    if (r.drop) {
      const d = document.createElement('i'); d.className = 'fx-drop';
      d.style.cssText = at(r.drop[0], r.drop[1]) + '--fall:' + ((r.drop[2] - r.drop[1]) / 100 * box.h).toFixed(1) + 'px';
      fx.appendChild(d);
      const s = document.createElement('i'); s.className = 'fx-splash';
      s.style.cssText = at(r.drop[0], r.drop[2]);
      fx.appendChild(s);
    }
    if (r.shaft) {
      const [x, y, w, h] = r.shaft;
      const s = document.createElement('i'); s.className = 'fx-shaft';
      s.style.cssText = at(x, y) + 'width:' + w + '%;height:' + h + '%';
      fx.appendChild(s);
    }
    if (r.clouds) {
      const [x, y, w, h] = r.clouds;
      const win = document.createElement('i'); win.className = 'fx-window';
      win.style.cssText = at(x, y) + 'width:' + w + '%;height:' + h + '%';
      for (let k = 0; k < 3; k++) { const c = document.createElement('b'); c.style.cssText = '--k:' + k; win.appendChild(c); }
      fx.appendChild(win);
    }
    drift.appendChild(fx);
    const cv = document.createElement('canvas');
    cv.className = 'sc-canvas';
    drift.appendChild(cv);
    el.appendChild(drift);
    frame.insertBefore(el, dimEl);
    if (box.whole) el.classList.add('is-whole');
    return { id, el, drift, canvas: cv, box, life: null };
  }

  // -- life: embers, sparks, motes, smoke ------------------------------------
  //  One small canvas per room, drawn at most once a frame with premade
  //  sprites. It stops whenever the room is not on screen or the tab is hidden.
  function sprite(rgb, size) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), h = size / 2;
    const gr = g.createRadialGradient(h, h, 0, h, h, h);
    gr.addColorStop(0, 'rgba(' + rgb + ',1)'); gr.addColorStop(.25, 'rgba(' + rgb + ',.55)'); gr.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = gr; g.fillRect(0, 0, size, size);
    return c;
  }
  const S_EMBER = sprite('255,170,70', 32), S_SPARK = sprite('255,214,140', 24), S_MOTE = sprite('255,236,200', 16), S_SMOKE = sprite('200,190,180', 64);

  function Life(rm) {
    const r = ROOMS[rm.id];
    if (!(r.embers || r.sparks || r.motes || r.smoke)) return null;
    const cv = rm.canvas, g = cv.getContext('2d');
    let w = 0, h = 0, ps = [], raf = 0, last = 0, acc = 0, sparkT = 0.6;
    const rand = (a, b) => a + Math.random() * (b - a);
    function size() {
      const b = rm.el.getBoundingClientRect();
      const k = Math.min(1.25, devicePixelRatio || 1);
      w = cv.width = Math.round(rm.box.w * k / 1); h = cv.height = Math.round(rm.box.h * k);
      cv.style.width = '100%'; cv.style.height = '100%';
      return b;
    }
    size();
    const X = (p) => p / 100 * w, Y = (p) => p / 100 * h, U = w / 1920;
    if (r.motes) for (let i = 0; i < r.motes.n; i++) ps.push(mote(true));
    function mote(init) {
      const m = r.motes;
      return { t: 'm', x: X(rand(m.x[0], m.x[1])), y: X(0) + Y(rand(m.y[0], m.y[1])), vx: rand(-4, 4) * U, vy: rand(-3, 2) * U,
        s: rand(3, 7) * U, a: 0, ph: rand(0, 6.3), life: init ? rand(0, 14) : 0, max: rand(10, 18) };
    }
    function ember() {
      const e = r.embers;
      return { t: 'e', x: X(rand(e.x[0], e.x[1])), y: Y(rand(e.y[0], e.y[1])), vx: rand(-14, 14) * U, vy: -rand(60, 130) * U,
        s: rand(7, 15) * U, life: 0, max: rand(1.6, 3.4), ph: rand(0, 6.3) };
    }
    function spark() {
      const e = r.sparks;
      return { t: 's', x: X(rand(e.x[0], e.x[1])), y: Y(rand(e.y[0], e.y[1])), vx: rand(-70, 70) * U, vy: -rand(140, 260) * U,
        s: rand(5, 9) * U, life: 0, max: rand(.45, .9) };
    }
    function smoke(o) {
      return { t: 'k', x: X(o[0]) + rand(-6, 6) * U, y: Y(o[1]), vx: rand(-6, 6) * U, vy: -rand(26, 40) * U,
        s: rand(26, 40) * U, life: 0, max: rand(4, 6), ph: rand(0, 6.3) };
    }
    function step(now) {
      raf = requestAnimationFrame(step);
      const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
      if (r.embers) { acc += dt * r.embers.rate; while (acc > 1) { acc--; ps.push(ember()); } }
      if (r.sparks) { sparkT -= dt; if (sparkT < 0) { const n = 3 + (Math.random() * 6 | 0); for (let i = 0; i < n; i++) ps.push(spark()); sparkT = rand(1.4, 3.6); } }
      if (r.smoke && Math.random() < dt * 1.6) r.smoke.forEach((o) => ps.push(smoke(o)));
      g.clearRect(0, 0, w, h);
      const keep = [];
      for (const p of ps) {
        p.life += dt;
        if (p.t === 'm') {
          p.ph += dt * .7; p.x += (p.vx + Math.sin(p.ph) * 3 * U) * dt; p.y += (p.vy + Math.cos(p.ph * .8) * 2 * U) * dt;
          const f = Math.min(1, p.life / 3, (p.max - p.life) / 3);
          if (p.life > p.max) { keep.push(mote(false)); continue; }
          g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.max(0, f) * (.35 + .25 * Math.sin(p.ph * 2.3));
          g.drawImage(S_MOTE, p.x - p.s, p.y - p.s, p.s * 2, p.s * 2);
        } else if (p.t === 'e') {
          p.ph += dt * 3; p.x += (p.vx + Math.sin(p.ph) * 18 * U) * dt; p.y += p.vy * dt; p.vy *= (1 - dt * .15);
          if (p.life > p.max) continue;
          const f = 1 - p.life / p.max;
          g.globalCompositeOperation = 'lighter'; g.globalAlpha = f * (.7 + .3 * Math.sin(p.ph * 4));
          const s = p.s * (.5 + f * .5);
          g.drawImage(S_EMBER, p.x - s, p.y - s, s * 2, s * 2);
        } else if (p.t === 's') {
          p.vy += 520 * U * dt; p.x += p.vx * dt; p.y += p.vy * dt;
          if (p.life > p.max) continue;
          const f = 1 - p.life / p.max;
          g.globalCompositeOperation = 'lighter'; g.globalAlpha = f;
          g.drawImage(S_SPARK, p.x - p.s, p.y - p.s, p.s * 2, p.s * 2);
        } else {
          p.ph += dt; p.x += (p.vx + Math.sin(p.ph) * 10 * U) * dt; p.y += p.vy * dt;
          if (p.life > p.max) continue;
          const f = Math.min(p.life / 1.2, 1 - p.life / p.max);
          g.globalCompositeOperation = 'source-over'; g.globalAlpha = Math.max(0, f) * .13;
          const s = p.s * (1 + p.life * .35);
          g.drawImage(S_SMOKE, p.x - s, p.y - s, s * 2, s * 2);
        }
        keep.push(p);
      }
      ps = keep;
    }
    return {
      start() { if (!raf && !reduce.matches) { last = 0; raf = requestAnimationFrame(step); } },
      stop() { cancelAnimationFrame(raf); raf = 0; },
      resize() { size(); }
    };
  }
  const visible = () => !document.hidden;
  document.addEventListener('visibilitychange', () => {
    if (!room || !room.life) return;
    if (visible()) room.life.start(); else room.life.stop();
  });

  function wake(rm) {
    rm.el.classList.add('is-alive');
    if (reduce.matches) return;
    rm.life = rm.life || Life(rm);
    if (rm.life && visible()) rm.life.start();
  }
  function sleep(rm) {
    if (!rm) return;
    rm.el.classList.remove('is-alive');
    if (rm.life) rm.life.stop();
  }


  //  Lay the plate out for a side: 'l' text on the left, picture on the right;
  //  'r' the other way; 'b' (phones) the picture across the top.
  function setSide(side) {
    scene.dataset.side = side;
    const P = plate(side);
    Object.assign(frame.style, { left: P.x + 'px', top: P.y + 'px', width: P.w + 'px', height: P.h + 'px' });
  }
  function place(rm) {
    const b = rm.box;
    Object.assign(rm.el.style, { left: b.left + 'px', top: b.top + 'px', width: b.w + 'px', height: b.h + 'px' });
    rm.el.classList.toggle('is-whole', !!b.whole);
  }

  // -- the front page behind ---------------------------------------------------
  const wheel = document.getElementById('wheel');
  const wheelTo = (o, opt) => (wheel ? anim(wheel, { opacity: o }, opt) : Promise.resolve());

  // -- open --------------------------------------------------------------------
  //  A chapter is a page laid down over the front page, with its picture as a
  //  plate on the half the text is not on. The paper comes down first; the
  //  margin rule is drawn; then the plate is uncovered from the rule outwards
  //  while its picture settles, and the text rises on the other half
  //  (chamber.js). Closing runs it backwards. Only opacity, transform and
  //  clip-path move.
  //  The plate, shut against the rule and open.
  const SHUT = { l: 'inset(0% 100% 0% 0%)', r: 'inset(0% 0% 0% 100%)', b: 'inset(0% 0% 100% 0%)' };
  const OPEN = 'inset(0% 0% 0% 0%)';
  const UNCOVER = { duration: 0.9, ease: [0.65, 0, 0.25, 1] };
  const SETTLE = { duration: 1.5, ease: [0.16, 1, 0.3, 1] };
  const wait = (s) => new Promise((res) => setTimeout(res, reduce.matches ? 0 : s * 1000));

  function uncover(rm, delay) {
    const side = rm.box.side;
    frame.style.clipPath = SHUT[side];
    return Promise.all([
      anim(frame, { clipPath: [SHUT[side], OPEN] }, { ...UNCOVER, delay }),
      anim(rm.el, { transform: ['scale(1.08)', 'scale(1)'] }, { ...SETTLE, delay })
    ]).then(() => { if (room === rm) { rm.el.style.transform = ''; frame.style.clipPath = ''; } });
  }

  async function enter(id) {
    stopAll();
    const ready = load(id);
    if (room) { sleep(room); room.el.remove(); room = null; }
    const side = sideOf(id);
    setSide(side);
    frame.style.clipPath = SHUT[side];
    scene.classList.add('is-on');
    dimEl.style.opacity = '0';
    //  the paper comes down over the front page, and the rule is drawn
    paper.style.opacity = '0';
    seam.style.transform = 'scale(0)';
    wheelTo(0, { duration: 0.45, ease: 'easeOut' });
    anim(paper, { opacity: [0, 1] }, { duration: 0.45, ease: 'easeOut' });
    anim(seam, { transform: ['scale(0)', 'scale(1)'] }, { duration: 0.7, ease: [0.65, 0, 0.25, 1], delay: 0.15 });
    //  the picture, decoded before it is uncovered so the plate never shows paper
    const img = await Promise.race([ready, wait(0.6)]);
    const rm = room = build(id, img || { src: src(id) });
    wake(rm);
    rm.el.classList.add('is-drifting');
    uncover(rm, 0.3);
    //  the text starts to rise as the plate opens
    await wait(0.55);
  }

  //  (the page used to darken one side of a full-window room; the plate needs nothing)
  function lampsDown() { return Promise.resolve(); }

  async function swap(id) {
    if (!room) return enter(id);
    const old = room, side = sideOf(id);
    const img = await Promise.race([load(id), wait(0.7)]) || { src: src(id) };
    if (side === old.box.side) {
      //  the same plate: the next picture comes up over the last
      const rm = room = build(id, img);
      rm.el.style.opacity = '0';
      wake(rm);
      rm.el.classList.add('is-drifting');
      await Promise.all([
        anim(rm.el, { opacity: [0, 1], transform: ['scale(1.05)', 'scale(1)'] }, { duration: 0.8, ease: [0.4, 0, 0.2, 1] })
      ]);
      rm.el.style.transform = '';
      sleep(old); old.el.remove();
      return;
    }
    //  the plate moves across: it shuts against the rule, then opens on the other side
    await anim(frame, { clipPath: [OPEN, SHUT[old.box.side]] }, { duration: 0.35, ease: 'easeIn' });
    sleep(old); old.el.remove();
    setSide(side);
    const rm = room = build(id, img);
    wake(rm);
    rm.el.classList.add('is-drifting');
    await uncover(rm, 0);
  }

  async function leave() {
    if (!room) return;
    stopAll();
    const rm = room;
    const side = rm.box.side;
    anim(dimEl, { opacity: 0 }, { duration: 0.3 });
    anim(seam, { transform: ['scale(1)', 'scale(0)'] }, { duration: 0.45, ease: 'easeIn', delay: 0.1 });
    await anim(frame, { clipPath: [OPEN, SHUT[side]] }, { duration: 0.5, ease: [0.5, 0, 0.75, 0] });
    wheelTo(1, { duration: 0.45, ease: 'easeOut' });
    await anim(paper, { opacity: [1, 0] }, { duration: 0.45, ease: 'easeOut' });
    if (room !== rm) return;
    sleep(rm); rm.el.remove(); room = null;
    scene.classList.remove('is-on');
    frame.style.clipPath = '';
    if (wheel) { wheel.style.removeProperty('opacity'); }
  }

  function dim(p) {
    if (!room) return;
    dimEl.style.opacity = (Math.max(0, Math.min(1, p)) * 0.5).toFixed(3);
  }

  //  The window changes size: lay the plate and its picture out again.
  let rz = 0;
  addEventListener('resize', () => {
    cancelAnimationFrame(rz);
    rz = requestAnimationFrame(() => {
      if (!room) return;
      room.box = rest(room.id);
      setSide(room.box.side);
      place(room);
      if (room.life) room.life.resize();
    });
  });

  window.Scenes = { has, side: sideOf, enter, lampsDown, swap, leave, dim, preload: load };
})();
