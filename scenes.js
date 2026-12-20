// ---- THE SCENES ----------------------------------------------------------
//  Every medallion on the wheel is a window onto a larger painting. Opening a
//  chapter, the circle opens outwards onto that room: the wide picture's
//  centre square is the medallion's own picture (same pixels, same framing —
//  Photos/wheel/<id>-wide.webp, centre square at x 420–1500 of 1920), so the
//  scene is laid exactly over the medallion first and then grows to fill the
//  window. The room comes alive for a moment, then the lamps turn down on one
//  side and the chapter rises there (chamber.js decides when).
//
//    Scenes.has(id)                    is there a scene for this chapter
//    Scenes.side(id)                   'l' | 'r' | 'b' — where the text goes
//    Scenes.enter(id, originEl, opts)  → promise, resolves once the room is open
//    Scenes.lampsDown()                → promise, the text side darkens
//    Scenes.swap(id)                   → promise, crossfade to another room
//    Scenes.leave(originEl)            → promise, back into the medallion
//    Scenes.dim(p)                     extra dark, 0..1, as a long chapter scrolls
//
//  Everything that moves is opacity / transform / clip-path, or a small
//  canvas of particles. Nothing runs while no scene is shown or the tab is
//  hidden. With reduced motion the room simply appears, still.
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
    const big = Math.min(2, devicePixelRatio || 1) * innerWidth > 1500;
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
    const i = new Image(); i.decoding = 'async'; i.src = 'Photos/wheel/' + id + '-wide-1280.webp';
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
  const scene = document.createElement('div');
  scene.className = 'scene';
  scene.setAttribute('aria-hidden', 'true');
  scene.innerHTML =
    '<div class="sc-frame">' +
      '<div class="sc-shade" data-for="l"></div><div class="sc-shade" data-for="r"></div><div class="sc-shade" data-for="b"></div>' +
      '<div class="sc-dim"></div>' +
    '</div>' +
    '';
  const frame = scene.querySelector('.sc-frame');
  const shades = Array.from(scene.querySelectorAll('.sc-shade'));
  const dimEl = scene.querySelector('.sc-dim');
  const chamberEl = document.getElementById('chamber');
  document.body.insertBefore(scene, chamberEl || null);

  let room = null;          // { id, el, life }
  let running = [];
  const stopAll = () => { running.forEach((a) => { try { a.stop(); } catch (e) {} }); running = []; };
  function anim(el, kf, opt) {
    if (!motionOK()) {
      for (const k in kf) {
        const v = Array.isArray(kf[k]) ? kf[k][kf[k].length - 1] : kf[k];
        if (k === 'opacity') el.style.opacity = v;
        else if (k === 'transform') el.style.transform = v;
        else if (k === 'clipPath') el.style.clipPath = v;
      }
      return Promise.resolve();
    }
    const a = M.animate(el, kf, opt);
    running.push(a);
    return a.finished || a;
  }

  //  Where the picture rests: big enough to cover the window, with the room's
  //  focus on the lit side (a third of the way in), never showing an edge.
  function rest(id) {
    const r = ROOMS[id], vw = innerWidth, vh = innerHeight, side = sideOf(id);
    const fx = r.focus[0] / 100, fy = r.focus[1] / 100;
    const tx = side === 'b' ? .5 : (r.at != null ? (side === 'l' ? 1 - r.at : r.at) : (side === 'l' ? .7 : .3));
    const ty = side === 'b' ? .27 : .5;
    let s = Math.max(vw / W, vh / H);
    s = Math.max(s, (tx * vw / fx) / W, ((1 - tx) * vw / (1 - fx)) / W);
    if (side === 'b') s = Math.max(s, (ty * vh / fy) / H * 0.9);
    const w = W * s, h = H * s;
    const left = Math.min(0, Math.max(vw - w, tx * vw - fx * w));
    const top = Math.min(0, Math.max(vh - h, ty * vh - fy * h));
    return { left, top, w, h, side };
  }

  //  Where the medallion's picture is now: the scene starts as exactly that.
  function medalBox(originEl) {
    if (!originEl || !originEl.isConnected) return null;
    const medal = originEl.closest('.medal') || originEl;
    const img = medal.querySelector('img');
    const disc = medal.querySelector('.medal-disc') || medal;
    if (!img) return null;
    const ir = img.getBoundingClientRect(), dr = disc.getBoundingClientRect();
    if (!ir.width || ir.bottom < 0 || ir.top > innerHeight) return null;
    const w = ir.width / SQW;
    return {
      left: ir.left - SQ0 * w, top: ir.top, w, h: ir.height,
      cx: dr.left + dr.width / 2, cy: dr.top + dr.height / 2, r: dr.width / 2, disc: dr
    };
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
    frame.insertBefore(el, shades[0]);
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

  function setSide(side, instant) {
    scene.dataset.side = side;
    shades.forEach((s) => {
      const on = s.dataset.for === side && scene.classList.contains('lamps-down');
      if (instant || !motionOK()) s.style.opacity = on ? '1' : '0';
    });
  }

  // -- the wheel behind ---------------------------------------------------------
  const wheel = document.getElementById('wheel');
  const wheelTo = (o, opt) => (wheel ? anim(wheel, { opacity: o }, opt) : Promise.resolve());

  // -- open --------------------------------------------------------------------
  //  The scene simply grows out of the medallion. Only transform and opacity
  //  move, so the whole opening runs on the compositor: three copies of the
  //  picture ride one transform —
  //    core  the medallion's own picture, already decoded: frame one is exactly
  //          the medallion, so nothing jumps;
  //    soft  the whole scene with its edges feathered away, fading in first, so
  //          the room appears around the medallion from the middle outwards;
  //    full  the whole scene, fading in last to fill the corners.
  //  Once the full scene is opaque the other two are identical pixels and go.
  const OPEN = { type: 'spring', visualDuration: 0.7, bounce: 0 };
  const CLOSE = { type: 'spring', visualDuration: 0.55, bounce: 0 };
  const startOf = (from, F) => 'translate(' + (from.left - F.left).toFixed(2) + 'px, ' +
    (from.top - F.top).toFixed(2) + 'px) scale(' + (from.w / F.w).toFixed(5) + ')';
  const REST = 'translate(0px, 0px) scale(1)';

  //  Where the medallion's circle sits inside the room, in the room's own pixels.
  function disc(from, F) {
    const k = from.w / F.w;
    return { x: (from.cx - from.left) / k, y: (from.cy - from.top) / k, r: from.r / k };
  }
  function layers(rm, originEl, from) {
    const F = rm.box, d = disc(from, F), drift = rm.el.querySelector('.sc-drift');
    const full = drift.querySelector('.sc-pic');
    const soft = full.cloneNode(false);
    soft.className = 'sc-soft';
    //  Feathered on all four sides, inside the picture: solid across the
    //  medallion's own square, dissolving to nothing before any edge, so no
    //  straight line of the picture can ever show while it is smaller than the
    //  window. Two gradients, intersected.
    const x0 = Math.max(0, d.x - d.r) / F.w * 100, x1 = Math.min(F.w, d.x + d.r) / F.w * 100;
    const across = 'linear-gradient(to right, transparent 0%, #000 ' + (x0 * 0.55).toFixed(1) + '%, #000 ' +
      x0.toFixed(1) + '%, #000 ' + x1.toFixed(1) + '%, #000 ' + (x1 + (100 - x1) * 0.45).toFixed(1) + '%, transparent 100%)';
    const down = 'linear-gradient(to bottom, transparent 0%, #000 7%, #000 93%, transparent 100%)';
    soft.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;' +
      '-webkit-mask-image:' + across + ',' + down + ';-webkit-mask-composite:source-in;' +
      'mask-image:' + across + ',' + down + ';mask-composite:intersect;';
    drift.appendChild(soft);
    let core = null;
    const pic = originEl && originEl.querySelector && originEl.querySelector('img');
    if (pic && pic.complete && pic.naturalWidth) {
      core = document.createElement('img');
      core.className = 'sc-core'; core.alt = ''; core.decoding = 'sync';
      core.src = pic.currentSrc || pic.src;
      core.style.cssText = 'position:absolute;left:' + (d.x - d.r) + 'px;top:' + (d.y - d.r) + 'px;width:' + (2 * d.r) + 'px;height:' + (2 * d.r) + 'px;border-radius:50%;object-fit:cover;';
      drift.appendChild(core);
    }
    return { full, soft, core };
  }

  async function enter(id, originEl, opts) {
    opts = opts || {};
    stopAll();
    const from = !opts.fade && medalBox(originEl);
    const ready = load(id);
    //  From the wheel the medallion stands in, so there is nothing to wait for.
    //  Without it, wait briefly for the picture so a fade doesn't show paper.
    const img = from ? null : await Promise.race([ready, new Promise((res) => setTimeout(res, 450))]);
    if (room) { sleep(room); room.el.remove(); room = null; }
    const rm = room = build(id, img || { src: src(id) });
    scene.classList.add('is-on');
    scene.classList.remove('lamps-down');
    setSide(rm.box.side, true);
    dimEl.style.opacity = '0';
    scene.style.opacity = '1';
    if (from && motionOK()) {
      const F = rm.box, L = layers(rm, originEl, from);
      rm.el.style.transformOrigin = '0 0';
      rm.el.style.transform = startOf(from, F);
      L.full.style.opacity = '0';
      L.soft.style.opacity = '0';
      wake(rm);
      wheelTo(0, { duration: 0.4, ease: 'easeOut', delay: 0.1 });
      const grow = anim(rm.el, { transform: [startOf(from, F), REST] }, OPEN);
      //  the room is decoded before its copies fade in, so they never flash paper
      const shown = (L.full.decode ? L.full.decode().catch(() => {}) : ready).then(() => {
        if (room !== rm) return;
        return Promise.all([
          anim(L.soft, { opacity: [0, 1] }, { duration: 0.4, ease: 'easeOut' }),
          //  the hard-edged copy only once the scene has reached the window's edges
          anim(L.full, { opacity: [0, 1] }, { duration: 0.3, ease: 'easeInOut', delay: 0.48 })
        ]);
      });
      Promise.all([grow, shown]).then(() => {
        if (room !== rm) return;
        L.soft.remove(); if (L.core) L.core.remove();
        rm.el.style.transform = '';
        rm.el.classList.add('is-drifting');
      });
      //  let the page start rising while the last of the growth settles
      await new Promise((res) => setTimeout(res, 480));
      return;
    } else {
      frame.style.clipPath = '';
      rm.el.style.transform = '';
      wake(rm);
      if (motionOK()) {
        anim(scene, { opacity: [0, 1] }, { duration: 0.7, ease: 'easeOut' });
        await wheelTo(0, { duration: 0.5 });
      } else if (wheel) wheel.style.opacity = '0';
    }
    if (room !== rm) return;
    rm.el.style.clipPath = '';
    rm.el.style.transform = '';
    rm.el.classList.add('is-drifting');
  }

  //  The lamps go down on the text side. The room goes on living on the other.
  function lampsDown() {
    if (!room) return Promise.resolve();
    scene.classList.add('lamps-down');
    const side = scene.dataset.side;
    const ps = shades.map((s) => anim(s, { opacity: s.dataset.for === side ? 1 : 0 }, { duration: 1.1, ease: [0.4, 0, 0.2, 1] }));
    return Promise.all(ps);
  }

  async function swap(id) {
    if (!room) return enter(id, null, { fade: true });
    const old = room;
    const img = await Promise.race([load(id), new Promise((res) => setTimeout(res, 700))]) || { src: src(id) };
    const rm = room = build(id, img);
    rm.el.style.opacity = '0';
    wake(rm);
    rm.el.classList.add('is-drifting');
    const side = rm.box.side;
    scene.dataset.side = side;
    await Promise.all([
      anim(rm.el, { opacity: [0, 1] }, { duration: 0.75, ease: [0.4, 0, 0.2, 1] }),
      ...shades.map((s) => anim(s, { opacity: s.dataset.for === side ? 1 : 0 }, { duration: 0.75 }))
    ]);
    sleep(old); old.el.remove();
  }

  async function leave(originEl) {
    if (!room) return;
    stopAll();
    const rm = room;
    scene.classList.remove('lamps-down');
    const to = medalBox(originEl);
    const lift = shades.map((s) => anim(s, { opacity: 0 }, { duration: 0.45, ease: 'easeOut' }));
    anim(dimEl, { opacity: 0 }, { duration: 0.4 });
    if (to && motionOK()) {
      const F = rm.box, L = layers(rm, originEl, to);
      rm.el.classList.remove('is-drifting');
      rm.el.style.transformOrigin = '0 0';
      //  the scene folds back into the medallion: the corners go first, then
      //  the feathered room, leaving only the medallion's own picture to land
      wheelTo(1, { duration: 0.4, ease: 'easeOut', delay: 0.12 });
      anim(L.full, { opacity: [1, 0] }, { duration: 0.28, ease: 'easeOut' });
      anim(L.soft, { opacity: [1, 0] }, { duration: 0.34, ease: 'easeIn', delay: 0.14 });
      await anim(rm.el, { transform: [REST, startOf(to, F)] }, CLOSE);
    } else if (motionOK()) {
      wheelTo(1, { duration: 0.6, delay: 0.2 });
      await anim(scene, { opacity: 0 }, { duration: 0.6, ease: 'easeOut' });
    } else if (wheel) wheel.style.opacity = '1';
    if (room !== rm) return;
    sleep(rm); rm.el.remove(); room = null;
    scene.classList.remove('is-on');
    scene.style.opacity = '';
    if (wheel) wheel.style.removeProperty('opacity');
  }

  function dim(p) {
    if (!room) return;
    dimEl.style.opacity = (Math.max(0, Math.min(1, p)) * 0.62).toFixed(3);
  }

  //  The window changes size: put the room where it rests now.
  let rz = 0;
  addEventListener('resize', () => {
    cancelAnimationFrame(rz);
    rz = requestAnimationFrame(() => {
      if (!room) return;
      const b = rest(room.id);
      room.box = b;
      Object.assign(room.el.style, { left: b.left + 'px', top: b.top + 'px', width: b.w + 'px', height: b.h + 'px' });
      if (room.life) room.life.resize();
      setSide(b.side, true);
    });
  });

  window.Scenes = { has, side: sideOf, enter, lampsDown, swap, leave, dim, preload: load };
})();
