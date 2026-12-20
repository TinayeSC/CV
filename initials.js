// ---- THE PAINTED INITIALS --------------------------------------------------
//  After the Red Book: each chapter's title opens with a great red letter set
//  over a small painted scene: a night lake and a castle, a furnace, a comet
//  over a tower. Every scene is painted here in SVG: flat gouache shapes in
//  ultramarine, indigo and ochre, given a wavering hand-cut edge and a paint
//  grain by two shared filters. So there's nothing to download, and they're
//  sharp at any size.
//
//  The letter stays real text: the title reads, copies and is announced as
//  before. Only the first letter is wrapped, and the painting behind it is
//  aria-hidden.
//
//  ART SLOT: to replace a painted scene with a picture, give the section's
//  <h2> data-initial-art="path/to/image.webp". The picture is used in its place.
(function () {
  const SVGNS = 'http://www.w3.org/2000/svg';

  // -- seeded randomness, so each scene is the same on every visit ------------
  function rng(seed) {
    let s = 0;
    for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // -- the palette of the Red Book's paintings --------------------------------
  const C = {
    night: ['#0d1440', '#1b2c7a', '#2b47a8'],
    dusk:  ['#152060', '#3a4fa0', '#d9a441'],
    dawn:  ['#23367f', '#6f86c4', '#f0c45a'],
    hill:  ['#0f1a52', '#1d3487', '#2e5aa6', '#1f5b6b', '#123a46'],
    water: '#1e3c95', waterHi: '#5f85d6',
    gold: '#f0c45a', ochre: '#d48a2c', fire: '#e2572b', red: '#c3202b',
    black: '#0b0a0c', stone: '#151a3a',
  };

  // -- the scenes -------------------------------------------------------------
  //  Each is a list of layers, back to front.
  const SCENES = {
    about:     { sky: 'night', moon: [74, 16, 'crescent'], stars: 6, hills: [[58, 3, 0], [66, 4, 1]], water: 74, feature: 'castle' },
    building:  { sky: 'night', stars: 9, hills: [[64, 3, 0], [76, 3, 3]], feature: 'furnace' },
    projects:  { sky: 'night', stars: 22, comet: true, hills: [[70, 2, 0], [80, 3, 4]], feature: 'tower' },
    //  education: the sun-headed sage from the tapestry, seen side-on in his
    //  chair, a flower in his hand, under a dawn sky
    education: { sky: 'dawn', hills: [[56, 4, 1], [70, 3, 3]], feature: 'sage' },
    events:    { sky: 'dusk', stars: 4, moon: [24, 20, 'full'], water: 64, waves: true, feature: 'ship' },
    work:      { sky: 'dawn', sun: [76, 22, 'full'], hills: [[46, 9, 2, 'peaks'], [70, 3, 3]], feature: 'road' },
    toolbox:   { sky: 'night', moon: [24, 18, 'crescent'], stars: 10, hills: [[72, 2, 4]], feature: 'flask' },
    library:   { sky: 'dusk', sun: [32, 24, 'full'], moon: [68, 24, 'crescent'], hills: [[74, 2, 3]], feature: 'spires' },
    contact:   { sky: 'dawn', sun: [70, 58, 'rising'], hills: [[64, 3, 1]], water: 70, feature: 'bird' },
    //  the front page: home. Jacarandas in flower over red earth strewn with
    //  their fallen blossom, granite balancing rocks on a kopje and the
    //  conical tower of Great Zimbabwe on the hills, under a warm dawn.
    folio:     { sky: 'dawn', hills: [[58, 4, 3]], feature: 'zimbabwe' },
  };

  const el = (name, attrs, parent) => {
    const n = document.createElementNS(SVGNS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  };
  const f = (x) => (Math.round(x * 10) / 10).toString();

  //  a ridge of hills (or peaks) across the scene, top at y, wobbling by amp
  function ridge(r, y, amp, peaks) {
    let d = 'M-4 ' + f(y + r() * amp);
    const n = peaks ? 4 : 5;
    for (let i = 1; i <= n; i++) {
      const x = -4 + (108 / n) * i;
      const px = x - 108 / n / 2;
      if (peaks) d += ' L' + f(px) + ' ' + f(y - amp * (0.9 + r() * 0.8)) + ' L' + f(x) + ' ' + f(y + r() * amp);
      else d += ' Q' + f(px) + ' ' + f(y - amp * (0.6 + r() * 1.2)) + ' ' + f(x) + ' ' + f(y + (r() - 0.3) * amp);
    }
    return d + ' L104 104 L-4 104 Z';
  }

  //  short strokes of lighter paint, as a brush leaves on a flat ground
  function strokes(g, r, n, x0, y0, w, h, colour, op) {
    for (let i = 0; i < n; i++) {
      const x = x0 + r() * w, y = y0 + r() * h, l = 3 + r() * 9;
      el('path', { d: 'M' + f(x) + ' ' + f(y) + ' q' + f(l / 2) + ' ' + f((r() - 0.5) * 1.6) + ' ' + f(l) + ' 0',
        stroke: colour, 'stroke-width': f(0.6 + r() * 1.1), 'stroke-linecap': 'round', fill: 'none', opacity: op }, g);
    }
  }

  const FEATURES = {
    boat(g) {
      el('path', { d: 'M58 64 L74 64 L71 67.5 L61 67.5 Z', fill: '#5a2a1a' }, g);
      el('path', { d: 'M66 64 L66 54 L72 62.5 Z', fill: '#efe2c4' }, g);
      el('path', { d: 'M66 54 L69 55 L66 56 Z', fill: C.red }, g);
    },
    castle(g) {
      const k = C.stone;
      el('path', { d: 'M36 74 L36 56 L39 56 L39 52 L41 52 L41 56 L44 56 L44 44 L46 40 L48 44 L48 56 L52 56 L52 48 L54 45 L56 48 L56 60 L60 60 L60 54 L62 54 L62 60 L64 60 L64 74 Z', fill: k }, g);
      [[45.2, 49], [53.2, 52], [40, 62], [57, 66]].forEach(([x, y]) => el('rect', { x, y, width: 1.4, height: 2, fill: C.gold }, g));
      //  its reflection in the lake, broken by the water
      el('path', { d: 'M36 75 L64 75 L62 84 L56 84 L55 90 L48 88 L46 94 L44 86 L38 84 Z', fill: k, opacity: 0.55 }, g);
    },
    furnace(g) {
      el('path', { d: 'M34 86 L34 48 Q34 40 42 38 L42 30 L58 30 L58 38 Q66 40 66 48 L66 86 Z', fill: '#3a2a6a' }, g);
      for (let y = 44; y < 86; y += 6) el('path', { d: 'M34 ' + y + ' L66 ' + y, stroke: '#1a1440', 'stroke-width': 0.7 }, g);
      el('path', { d: 'M42 86 L42 68 Q50 58 58 68 L58 86 Z', fill: C.fire }, g);
      el('path', { d: 'M45 86 L45 72 Q50 64 55 72 L55 86 Z', fill: C.gold }, g);
      el('rect', { x: 46, y: 24, width: 8, height: 7, fill: '#2a1f55' }, g);
    },
    tower(g) {
      el('path', { d: 'M44 82 L46 44 L42 44 L50 32 L58 44 L54 44 L56 82 Z', fill: C.stone }, g);
      el('rect', { x: 49, y: 50, width: 2, height: 3.4, fill: C.gold }, g);
      el('rect', { x: 49, y: 62, width: 2, height: 3.4, fill: C.gold }, g);
    },
    zimbabwe(g) {
      const R = rng('zimbabwe');
      //  red earth, and the blossom fallen on it
      el('path', { d: 'M-4 74 Q30 70 52 73 T104 72 L104 104 L-4 104 Z', fill: '#9a3b22' }, g);
      el('path', { d: 'M-4 82 Q40 78 104 83 L104 104 L-4 104 Z', fill: '#7a2c1a' }, g);
      for (let i = 0; i < 70; i++) {
        el('circle', { cx: f(R() * 100), cy: f(74 + R() * 26), r: f(0.5 + R() * 0.9), fill: R() < 0.5 ? '#8f6fd1' : '#b49ae6', opacity: 0.9 }, g);
      }
      //  the kopje: granite boulders balanced one on another
      el('path', { d: 'M60 72 Q62 62 70 62 Q78 62 80 72 Z', fill: '#6d6a78' }, g);
      el('ellipse', { cx: 71, cy: 58, rx: 5.5, ry: 4.2, fill: '#8a8794' }, g);
      el('ellipse', { cx: 72, cy: 51.4, rx: 3.6, ry: 2.8, fill: '#a3a0ab' }, g);
      el('ellipse', { cx: 71.2, cy: 46.8, rx: 2.4, ry: 2, fill: '#b7b4bd' }, g);
      //  the conical tower of Great Zimbabwe and a run of its dry-stone wall
      el('path', { d: 'M22 72 L23.5 56 Q26 52 28.5 56 L30 72 Z', fill: '#b9a27a' }, g);
      for (let y = 58; y < 72; y += 2.2) el('path', { d: 'M' + f(23.4 - (y - 56) * 0.09) + ' ' + f(y) + ' L' + f(28.6 + (y - 56) * 0.09) + ' ' + f(y), stroke: '#7d6a4c', 'stroke-width': 0.4 }, g);
      el('path', { d: 'M8 72 Q10 66 18 65 L34 65 Q40 66 42 72 Z', fill: '#a58d66' }, g);
      for (let y = 67; y < 72; y += 1.8) el('path', { d: 'M10 ' + f(y) + ' L41 ' + f(y), stroke: '#7d6a4c', 'stroke-width': 0.35 }, g);
      //  two jacarandas in flower, framing the letter
      const tree = (x, y, w, flip) => {
        const s = flip ? -1 : 1;
        el('path', { d: 'M' + f(x) + ' 90 Q' + f(x + s * 1.5) + ' 74 ' + f(x - s * 1) + ' ' + f(y + 6) +
          ' M' + f(x + s * 0.2) + ' 78 Q' + f(x + s * 5) + ' 70 ' + f(x + s * 9) + ' ' + f(y + 8) +
          ' M' + f(x - s * 0.5) + ' 74 Q' + f(x - s * 5) + ' 68 ' + f(x - s * 8) + ' ' + f(y + 9),
          stroke: '#2a1a14', 'stroke-width': 2.2, fill: 'none', 'stroke-linecap': 'round' }, g);
        for (let i = 0; i < 60; i++) {
          const a = R() * Math.PI * 2, d = Math.sqrt(R());
          el('ellipse', { cx: f(x + Math.cos(a) * d * w), cy: f(y + Math.sin(a) * d * w * 0.55), rx: f(2.2 + R() * 2.4), ry: f(1.6 + R() * 1.6),
            fill: ['#6a4fb8', '#7e62cc', '#9a7fe0', '#b39bf0'][Math.floor(R() * 4)], opacity: 0.95 }, g);
        }
      };
      tree(11, 34, 21, false);
      tree(90, 30, 20, true);
    },
    sage(g) {
      const robe = '#2f7a5a', robeLo = '#1f5642', wood = '#6b3d1c';
      //  the chair, side-on: its tall back behind him, the seat, the legs
      el('path', { d: 'M82 30 L86 30 L86 95 L82 95 Z', fill: wood }, g);
      el('path', { d: 'M50 64 L86 64 L86 68 L50 68 Z', fill: '#8a5228' }, g);
      el('path', { d: 'M52 68 L55 68 L55 95 L52 95 Z', fill: wood }, g);
      el('path', { d: 'M55 82 L82 82', stroke: wood, 'stroke-width': 1.6 }, g);
      //  the long robe: back, lap and the fall to his feet
      el('path', { d: 'M68 34 Q62 46 64 62 L50 62 Q44 64 44 72 L46 90 L58 90 L57 72 L82 70 L82 44 Q81 35 74 33 Z', fill: robe }, g);
      el('path', { d: 'M64 62 L50 62 Q46 64 46 70 L58 70 Z', fill: robeLo, opacity: .55 }, g);
      el('path', { d: 'M72 38 Q76 52 74 68', stroke: robeLo, 'stroke-width': 1.2, fill: 'none' }, g);
      //  red slippers, his arm, the hand and the flower
      el('path', { d: 'M40 92 Q42 88 48 89 L58 89 L58 92 Z', fill: C.red }, g);
      el('path', { d: 'M70 42 Q66 52 56 55', stroke: robe, 'stroke-width': 6, 'stroke-linecap': 'round', fill: 'none' }, g);
      el('circle', { cx: 54, cy: 55.5, r: 2.4, fill: '#e8b27a' }, g);
      el('path', { d: 'M54 55 Q52 46 50 38', stroke: '#2a5a2a', 'stroke-width': 1, fill: 'none' }, g);
      el('path', { d: 'M51.5 46 Q48 44 47 46 Q49 47.5 51.5 46 Z', fill: '#2a5a2a' }, g);
      el('circle', { cx: 50, cy: 37, r: 2.6, fill: C.red }, g);
      el('circle', { cx: 50, cy: 37, r: 1, fill: C.gold }, g);
      //  the sun for a head: a gold disc in a crown of red and gold rays,
      //  his face in profile, looking the way he faces
      const hx = 72, hy = 23;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2, b = a + Math.PI / 16, R = i % 2 ? 11 : 13.5;
        el('path', { d: 'M' + f(hx + Math.cos(a - .14) * 6.5) + ' ' + f(hy + Math.sin(a - .14) * 6.5) +
          ' L' + f(hx + Math.cos(a) * R) + ' ' + f(hy + Math.sin(a) * R) +
          ' L' + f(hx + Math.cos(a + .14) * 6.5) + ' ' + f(hy + Math.sin(a + .14) * 6.5) + ' Z',
          fill: i % 2 ? C.gold : C.fire }, g);
      }
      el('circle', { cx: hx, cy: hy, r: 7, fill: C.gold, stroke: C.ochre, 'stroke-width': .8 }, g);
      el('path', { d: 'M66.4 21.5 Q65.2 23.4 66.6 24.4', stroke: '#8a4a10', 'stroke-width': .8, fill: 'none' }, g);
      el('circle', { cx: 68.6, cy: 21.4, r: .75, fill: C.black }, g);
      el('path', { d: 'M67.6 26.3 L69.4 26.1', stroke: '#8a4a10', 'stroke-width': .7 }, g);
    },
    tree(g) {
      el('path', { d: 'M49 80 L50 58 L51 80 Z', fill: C.black }, g);
      el('path', { d: 'M50 60 Q40 56 42 46 Q40 36 50 34 Q60 32 60 42 Q64 52 56 56 Q54 60 50 60 Z', fill: '#123a46' }, g);
      el('path', { d: 'M46 44 Q50 38 55 42', stroke: '#2e5aa6', 'stroke-width': 1.4, fill: 'none', opacity: 0.7 }, g);
    },
    ship(g) {
      el('path', { d: 'M30 66 L70 66 L64 72 L36 72 Z', fill: C.black }, g);
      el('path', { d: 'M50 66 L50 38', stroke: C.black, 'stroke-width': 1.2 }, g);
      el('path', { d: 'M50 40 Q62 48 50 62 Z', fill: '#e9dcc0' }, g);
      el('path', { d: 'M49 42 Q38 50 49 62 Z', fill: '#d7c7a4' }, g);
      el('path', { d: 'M50 38 L56 40 L50 41 Z', fill: C.red }, g);
    },
    road(g) {
      el('path', { d: 'M46 100 Q56 90 50 84 Q44 78 52 74 Q58 71 54 68', stroke: C.ochre, 'stroke-width': 3.2, fill: 'none', 'stroke-linecap': 'round' }, g);
      el('path', { d: 'M46 100 Q56 90 50 84 Q44 78 52 74 Q58 71 54 68', stroke: C.gold, 'stroke-width': 1, fill: 'none', opacity: 0.6 }, g);
    },
    flask(g) {
      el('path', { d: 'M46 40 L46 54 Q34 60 36 72 Q40 84 50 84 Q60 84 64 72 Q66 60 54 54 L54 40 Z', fill: 'rgba(170, 210, 230, .25)', stroke: '#cfe0f0', 'stroke-width': 1.2 }, g);
      el('path', { d: 'M37.5 68 Q50 64 62.5 68 Q62 82 50 83 Q38 82 37.5 68 Z', fill: '#2fa37a' }, g);
      el('rect', { x: 44.5, y: 37, width: 11, height: 3.4, fill: C.ochre }, g);
      el('path', { d: 'M28 86 L72 86', stroke: C.black, 'stroke-width': 3 }, g);
    },
    spires(g) {
      el('path', { d: 'M20 80 L20 64 L23 56 L26 64 L26 70 L32 70 L32 58 L35 46 L38 58 L38 68 L44 68 L44 52 L47 40 L50 52 L50 66 L56 66 L56 56 L59 48 L62 56 L62 70 L68 70 L68 60 L71 54 L74 60 L74 80 Z', fill: C.stone }, g);
      [[46.3, 56], [34.3, 62], [58.3, 60], [22.3, 70]].forEach(([x, y]) => el('rect', { x, y, width: 1.4, height: 2, fill: C.gold }, g));
    },
    bird(g) {
      el('path', { d: 'M38 44 Q46 36 52 44 Q58 34 68 38 Q58 40 54 48 Q51 46 50 47 Q46 42 38 44 Z', fill: C.black }, g);
      el('path', { d: 'M52 46 L49 49 L53 48 Z', fill: C.black }, g);
    },
  };

  //  the shared paint: an uneven, hand-cut edge, and a dry gouache grain
  function defs() {
    if (document.getElementById('rb-defs')) return;
    const s = el('svg', { id: 'rb-defs', width: 0, height: 0, 'aria-hidden': 'true', focusable: 'false' });
    s.style.position = 'absolute';
    s.innerHTML =
      '<filter id="rb-hand" x="-5%" y="-5%" width="110%" height="110%">' +
        '<feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="2" seed="7" result="n"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" xChannelSelector="R" yChannelSelector="G"/>' +
      '</filter>' +
      '<filter id="rb-grain" x="0" y="0" width="100%" height="100%">' +
        '<feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="2" seed="3" result="t"/>' +
        '<feColorMatrix in="t" type="matrix" values="0 0 0 0 .85  0 0 0 0 .88  0 0 0 0 1  0 0 0 .6 -.36" result="g"/>' +
        '<feComposite in="g" in2="SourceGraphic" operator="in" result="gi"/>' +
        '<feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="gi"/></feMerge>' +
      '</filter>' +
      '<filter id="rb-ink" x="-10%" y="-10%" width="120%" height="120%">' +
        '<feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="1" seed="11" result="n"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G"/>' +
      '</filter>';
    document.body.appendChild(s);
  }

  function paint(id, key) {
    const sc = SCENES[id] || SCENES.about;
    key = key || id;
    const r = rng(key);
    const svg = el('svg', { class: 'rb-scene', viewBox: '0 0 100 100', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true', focusable: 'false' });
    const sky = C[sc.sky];
    const gid = 'rb-sky-' + key.replace(/[^a-z0-9-]/gi, '');
    const d = el('defs', {}, svg);
    const lg = el('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 }, d);
    el('stop', { offset: '0', 'stop-color': sky[0] }, lg);
    el('stop', { offset: '.55', 'stop-color': sky[1] }, lg);
    el('stop', { offset: '1', 'stop-color': sky[2] }, lg);

    const g = el('g', { filter: 'url(#rb-grain)' }, svg);
    const p = el('g', { filter: 'url(#rb-hand)' }, g);
    el('rect', { x: -5, y: -5, width: 110, height: 110, fill: 'url(#' + gid + ')' }, p);
    strokes(p, r, 26, -2, 2, 100, 56, 'rgba(160, 185, 255, .5)', 0.35);

    for (let i = 0; i < (sc.stars || 0); i++) {
      const x = 4 + r() * 92, y = 4 + r() * 40, s = 0.5 + r() * 0.9;
      el('path', { d: 'M' + f(x) + ' ' + f(y - s * 1.6) + ' L' + f(x + s * .4) + ' ' + f(y) + ' L' + f(x) + ' ' + f(y + s * 1.6) + ' L' + f(x - s * .4) + ' ' + f(y) + ' Z M' + f(x - s * 1.6) + ' ' + f(y) + ' L' + f(x) + ' ' + f(y - s * .4) + ' L' + f(x + s * 1.6) + ' ' + f(y) + ' L' + f(x) + ' ' + f(y + s * .4) + ' Z', fill: '#f4e6b0' }, p);
    }
    if (sc.comet) {
      el('path', { d: 'M78 14 Q56 20 26 40 Q58 24 79 17 Z', fill: 'rgba(240, 228, 190, .55)' }, p);
      el('circle', { cx: 79, cy: 15, r: 2.4, fill: '#fff4cc' }, p);
    }
    if (sc.bigstar) {
      const [x, y] = sc.bigstar;
      el('path', { d: 'M' + x + ' ' + (y - 11) + ' L' + (x + 1.3) + ' ' + (y - 1.3) + ' L' + (x + 7) + ' ' + y + ' L' + (x + 1.3) + ' ' + (y + 1.3) + ' L' + x + ' ' + (y + 15) + ' L' + (x - 1.3) + ' ' + (y + 1.3) + ' L' + (x - 7) + ' ' + y + ' L' + (x - 1.3) + ' ' + (y - 1.3) + ' Z', fill: '#f6e3a0' }, p);
      el('circle', { cx: x, cy: y, r: 1.6, fill: '#fff6d8' }, p);
    }
    if (sc.clouds) {
      [[14, 34, 9], [32, 30, 7], [50, 35, 10], [76, 31, 8], [92, 36, 7]].forEach(([x, y, w]) => {
        el('ellipse', { cx: x, cy: y, rx: w, ry: w * 0.42, fill: '#f2eee4' }, p);
        el('ellipse', { cx: x - w * 0.4, cy: y + 1.2, rx: w * 0.6, ry: w * 0.32, fill: '#e3e2e6' }, p);
        el('ellipse', { cx: x + w * 0.2, cy: y - w * 0.25, rx: w * 0.5, ry: w * 0.36, fill: '#fbf8f0' }, p);
      });
    }
    if (sc.sun) {
      const [x, y, kind] = sc.sun;
      el('circle', { cx: x, cy: y, r: kind === 'rising' ? 13 : 8, fill: C.gold }, p);
      el('circle', { cx: x, cy: y, r: kind === 'rising' ? 17 : 11, fill: 'none', stroke: C.ochre, 'stroke-width': 1.2, 'stroke-dasharray': '2 2.6' }, p);
    }
    if (sc.moon) {
      const [x, y, kind] = sc.moon;
      el('circle', { cx: x, cy: y, r: 5.5, fill: '#f3ead0' }, p);
      if (kind === 'crescent') el('circle', { cx: x - 2.6, cy: y - 1.4, r: 5, fill: sky[0] }, p);
    }
    (sc.hills || []).forEach(([y, amp, ci, peaks]) => {
      el('path', { d: ridge(r, y, amp, peaks === 'peaks'), fill: C.hill[ci] }, p);
      if (peaks === 'peaks') {
        //  snow on the peaks: a pale stroke along the ridge
        el('path', { d: ridge(rng(key + 'snow'), y, amp, true).split(' L104')[0], stroke: '#dfe6f5', 'stroke-width': 1.2, fill: 'none', opacity: 0.7 }, p);
      }
      strokes(p, r, 10, 0, y + 4, 100, 30, 'rgba(120, 160, 230, .6)', 0.3);
    });
    if (sc.town) {
      el('path', { d: 'M30 60 L30 54 L33 54 L33 50 L35 46 L37 50 L37 54 L41 54 L41 44 L42.5 37 L44 44 L44 54 L48 54 L48 51 L52 51 L52 55 L56 55 L56 52 L59 49 L62 52 L62 60 Z', fill: '#e8dcc0' }, p);
      el('path', { d: 'M30 60 L62 60', stroke: '#8a6a4a', 'stroke-width': 0.8 }, p);
      [[34.4, 52], [42, 47], [50, 53.5], [58.4, 55]].forEach(([x, y]) => el('rect', { x, y, width: 1, height: 1.6, fill: '#5a3a2a' }, p));
      el('path', { d: 'M41 44 L42.5 37 L44 44 Z', fill: C.red }, p);
    }
    if (sc.water) {
      el('rect', { x: -5, y: sc.water, width: 110, height: 40, fill: C.water }, p);
      strokes(p, r, sc.waves ? 30 : 16, 0, sc.water + 2, 100, 100 - sc.water, C.waterHi, 0.65);
    }
    if (FEATURES[sc.feature]) FEATURES[sc.feature](el('g', {}, p));
    if (sc.deep) {
      el('path', { d: 'M-4 ' + sc.deep + ' Q20 ' + (sc.deep - 2) + ' 40 ' + sc.deep + ' T104 ' + sc.deep + ' L104 104 L-4 104 Z', fill: '#121a4a' }, p);
      for (let i = 0; i < 9; i++) {
        const x = 6 + i * 11 + r() * 4, h = 6 + r() * 9, col = i % 3 === 1 ? '#3f8a5a' : (i % 3 === 2 ? '#d9a441' : C.red);
        el('path', { d: 'M' + f(x) + ' 100 Q' + f(x - 3) + ' ' + f(100 - h * .6) + ' ' + f(x - 2) + ' ' + f(100 - h) + ' M' + f(x) + ' 100 Q' + f(x + 2) + ' ' + f(100 - h * .5) + ' ' + f(x + 3.5) + ' ' + f(100 - h * .8),
          stroke: col, 'stroke-width': 1.3, fill: 'none', 'stroke-linecap': 'round' }, p);
      }
      strokes(p, r, 8, 0, sc.deep + 2, 100, 14, 'rgba(90, 120, 210, .7)', 0.5);
    }
    //  the dark frame, painted round the picture
    el('rect', { x: 1.5, y: 1.5, width: 97, height: 97, fill: 'none', stroke: C.black, 'stroke-width': 3.4, filter: 'url(#rb-hand)' }, svg);
    return svg;
  }

  // -- set the initials -------------------------------------------------------
  defs();
  const heads = document.querySelectorAll('.chamber section[data-ch] .section-head h2, .chamber .contact-final h2');
  heads.forEach((h2) => {
    if (h2.querySelector('.rb-initial')) return;
    const sec = h2.closest('section[data-ch]');
    const id = sec ? sec.dataset.ch : 'about';
    const sub = sec && sec.classList.contains('ch-sub');
    //  the first visible letter, wherever it sits inside the heading
    const walker = document.createTreeWalker(h2, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (/\S/.test(n.data) ? 1 : 3) });
    const t = walker.nextNode();
    if (!t) return;
    const at = t.data.search(/\S/);
    const rest = t.splitText(at);
    rest.splitText(1);
    const wrap = document.createElement('span');
    wrap.className = 'rb-initial' + (sub ? ' rb-small' : '');
    const art = h2.dataset.initialArt;
    if (art) {
      const img = document.createElement('img');
      img.className = 'rb-scene'; img.src = art; img.alt = ''; img.decoding = 'async';
      wrap.appendChild(img);
    } else {
      //  a sub-section of a chapter gets its own variation of the chapter's scene
      wrap.appendChild(paint(id, sub ? id + '-' + (sec.id || 'sub') : id));
    }
    const letter = document.createElement('span');
    letter.className = 'rb-letter';
    letter.textContent = rest.data;
    wrap.appendChild(letter);
    rest.replaceWith(wrap);
    h2.classList.add('rb-head');
  });

  // -- the front page: a folio of the Red Book ---------------------------------
  //  The name opens with a great painted T. The rest of it is set in blue
  //  Gothic capitals on two red panels framed in gold, and the motto and the
  //  line under it run beside the initial in black and red. The heading keeps
  //  its full name for screen readers (aria-label).
  const head = document.querySelector('.scroll-head');
  const h1 = head && head.querySelector('.banderole');
  const band = h1 && h1.querySelector('.banderole-band');
  if (head && band && !head.classList.contains('rb-folio')) {
    const name = band.textContent.trim().replace(/\s+/g, ' ');
    const words = name.split(' ');
    const first = words[0] || '';
    const ini = document.createElement('span');
    ini.className = 'rb-initial rb-folio-initial';
    ini.setAttribute('aria-hidden', 'true');
    ini.appendChild(paint('folio'));
    const L = document.createElement('span');
    L.className = 'rb-letter';
    L.textContent = first.charAt(0);
    ini.appendChild(L);
    //  panel one: the rest of the first word and the middle names; panel two:
    //  the surname
    const line1 = [first.slice(1)].concat(words.slice(1, -1)).join(' ');
    const line2 = words.length > 1 ? words[words.length - 1] : '';
    h1.setAttribute('aria-label', name);
    h1.textContent = '';
    [line1, line2].filter(Boolean).forEach((txt) => {
      const pnl = document.createElement('span');
      pnl.className = 'rb-panel';
      pnl.setAttribute('aria-hidden', 'true');
      pnl.textContent = txt;
      h1.appendChild(pnl);
    });
    head.insertBefore(ini, head.firstChild);
    //  the line under the motto: its separators in red, as rubrics
    const sm = head.querySelector('.scroll-motto');
    if (sm) sm.innerHTML = sm.innerHTML.replace(/ · /g, ' <b class="rb-rub">·</b> ').replace(/ → /g, ' <b class="rb-rub">→</b> ');
    head.classList.add('rb-folio');
  }
})();
