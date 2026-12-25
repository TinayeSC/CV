/* THE WALKING WORLD — the 3D half.
   Everything here is drawn in code: no models, no textures, no services.
   Shapes are built from vertex-coloured primitives, shaded as a woodcut
   (flat hand colouring, engraved lines that thicken in the shade), and then
   one full-screen pass draws the black key-block outlines, sky and paper.

   world.js owns the page and the scroll. It talks to this file through
     const w = WalkingWorld(canvas, { stops, reduced });
     w.goTo(x)      where the walker should be (world x along the road)
     w.leap(k, on)  step through a portal to chapter k; on.swap() when the old
                    place is gone, on.arrive() when the new one fills the view
     w.resize(), w.frame(dt), w.settle()
   The road runs along +x. The camera stands on the +z side of it and the
   scenes stand on the far side. Local forward for the walker is +x. */
(function () {
  'use strict';

  const SPACING = 15;                       // world units between two chapters
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /* -- small deterministic noise ------------------------------------------- */
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
    const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
  }
  function rng(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

  /* -- the lie of the land --------------------------------------------------- */
  const RIVER = SPACING * 4.5;
  const roadZ = (x) => 1.2 * Math.sin(x * 0.13) + 0.5 * Math.sin(x * 0.31 + 1);   // (repeated in the ground shader)
  const roadSlope = (x) => 0.156 * Math.cos(x * 0.13) + 0.155 * Math.cos(x * 0.31 + 1);
  const riverX = (z) => RIVER + 1.8 * Math.sin(z * 0.16);
  function land(x, z) {
    const back = roadZ(x) - z;
    let h = 0.16 * (noise(x * 0.5, z * 0.5) - 0.5) * smooth(0.8, 2.5, Math.abs(back));
    const hills = 2.6 + 2.0 * Math.sin(x * 0.13 + z * 0.06) + 1.5 * Math.sin(x * 0.27 + 2 - z * 0.11) + 1.6 * (noise(x * 0.12, z * 0.12) - 0.3);
    h += smooth(7, 24, back) * Math.max(0.3, hills) + smooth(24, 55, back) * 3.2;
    h -= smooth(2.5, 9, -back) * 0.7;
    return mix(h, -1.25, 1 - smooth(1.7, 3.3, Math.abs(x - riverX(z))));
  }
  function roadY(x) {
    const d = Math.abs(x - riverX(roadZ(x)));
    const deck = d < 5 ? 0.05 + 0.85 * Math.pow(Math.cos((d / 5) * Math.PI / 2), 1.5) : -9;
    return Math.max(land(x, roadZ(x)), deck);
  }

  window.WalkingWorld = function (canvas, opt) {
    const T = window.THREE;
    T.ColorManagement.enabled = false;      // colours are poster inks, used exactly as written
    const coarse = matchMedia('(pointer: coarse)').matches;
    const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.outputColorSpace = T.LinearSRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.autoClear = true;

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(34, 1, 0.5, 260);
    const V = (x, y, z) => new T.Vector3(x, y, z);

    const sun = new T.DirectionalLight(0xffffff, Math.PI);
    sun.castShadow = true;
    sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 60 });
    sun.shadow.bias = -0.0012; sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);

    /* ==== inks ============================================================== */
    const U = {                                // shared by every material
      uTime: { value: 0 },
      uFog: { value: new T.Color() },
      uTint: { value: new T.Color(1, 1, 1) },
      uGlow: { value: new T.Vector4(0, 0, 0, 0) },   // the nearest fire: xyz, strength
    };
    const INK_FRAG = `
      float wcD = clamp(reflectedLight.directDiffuse.r, 0.0, 1.0);
      vec3 wcN = normalize(normal);
      float wcDist = length(vViewPosition);
      vec3 wcCol = wcBase;
      #ifdef GROUND
        float rz = 1.2*sin(vW.x*.13) + .5*sin(vW.x*.31+1.);
        float off = abs(vW.z - rz) + .28*(wcNoise(vW.xz*1.7)-.5) + .1*(wcNoise(vW.xz*6.)-.5);
        float road = 1. - smoothstep(.84, .88, off);
        float verge = (1. - smoothstep(1.0, 1.5, off)) * (1.-road);
        float patchy = wcNoise(vW.xz*.23);
        wcCol = mix(vec3(.41,.51,.23), vec3(.58,.62,.31), smoothstep(.3,.75,patchy));
        wcCol = mix(wcCol, vec3(.33,.45,.25), smoothstep(8., 34., rz - vW.z)*.75);
        wcCol = mix(wcCol, vec3(.30,.40,.17), verge*.8);
        wcCol = mix(wcCol, vec3(.83,.66,.40), road);
        wcCol = mix(wcCol, vec3(.62,.50,.33), smoothstep(-.25,-.7,vW.y));
      #endif
      float wcShade = 1.0 - wcD;                                   // 0 lit, 1 dark
      #ifdef GROUND
        float dash = smoothstep(.45,.75, wcNoise(vec2(vW.x*1.3, vH*3.1)));
        wcShade = max(wcShade*.86, dash * mix(.52,.36,road));
      #endif
      // engraved lines: the same number per pixel at any distance
      float wcW = max(fwidth(vH), 1e-5);
      float wcL = log2(wcW * uPitch);
      float wcO = floor(wcL), wcF = wcL - wcO;
      float wob = .16*(wcNoise(vW.xy*3.+vW.zx*2.)-.5);
      float s1 = exp2(-wcO), s2 = s1*.5;
      float t1 = abs(fract(vH*s1 + wob) - .5)*2., t2 = abs(fract(vH*s2 + wob) - .5)*2.;
      float th = smoothstep(.34, 1.05, wcShade)*.86;
      float aa1 = wcW*s1*2.2, aa2 = wcW*s2*2.2;
      float ln = mix(1.-smoothstep(th-aa1, th+aa1, t1), 1.-smoothstep(th-aa2, th+aa2, t2), smoothstep(.55,.95,wcF));
      ln *= smoothstep(.0,.08,th);
      vec3 lit = wcCol * uTint;
      vec3 toned = mix(lit, lit*vec3(.70,.66,.70), smoothstep(.45,.7,wcShade));
      float glow = uGlow.w / (1. + .55*dot(vW-uGlow.xyz, vW-uGlow.xyz));
      toned = mix(toned, wcCol*vec3(1.25,.86,.52), clamp(glow,0.,.85));
      ln *= 1. - .6*clamp(glow,0.,1.);
      float fog = smoothstep(16., 95., wcDist);
      vec3 inkc = mix(vec3(.085,.06,.05), uFog*.55, fog*.75);
      vec3 outgoingLight = mix(mix(toned, uFog, fog*.42), inkc, ln*(1.-fog*.55));
      #ifdef FLAT
        outgoingLight = mix(wcBase, uFog, fog*.4*uFogged);
      #endif
      #ifdef PART
        outgoingLight = mix(outgoingLight, vec3(1.,.72,.24), uEdge * smoothstep(-.07, -.01, cut));      // the growing edge glows
        if (PART > 0. && !gl_FrontFacing && uEdge > 0.) outgoingLight = vec3(.93,.30,.12);
      #endif
      gInfo = vec4(wcN.xy, wcDist, 1. + dot(wcCol, vec3(.9,1.7,2.6)));
      #ifdef PORTAL
        vec2 pq = wcBase.rg*2. - 1.; float pr = length(pq);     // the throat: a night sky drawn inwards; pr is 1 at the hoop, less further in
        outgoingLight = vec3(.012,.010,.018) + vec3(.13,.05,.19) * smoothstep(.4,.85,wcNoise(pq*4. + vec2(uTime*.12,3.)));
        float band = abs(fract(pr*11. + uTime*.9 + .25*wcNoise(pq*5.)) - .5)*2.;
        outgoingLight = mix(outgoingLight, vec3(.80,.16,.10), (1. - smoothstep(.10,.24,band)) * smoothstep(.5,1.,pr));
        for (int k = 0; k < 2; k++) {
          vec2 g = pq * (7. + float(k)*6.) * (1. + .1*fract(uTime*.2)) + float(k)*17.3, c = floor(g), o = vec2(wcHash(c+3.1), wcHash(c+8.7)) * .7 + .15;
          outgoingLight += step(.45, wcHash(c + 1.7)) * (1. - smoothstep(.04, .13, length(fract(g) - o))) * (.65 + .35*sin(uTime*3. + wcHash(c)*40.));
        }
        gInfo = vec4(0., 0., wcDist, 3.);
      #endif
      #ifdef GATE
        outgoingLight = vec3(.02,.014,.012); gInfo = vec4(0., 0., wcDist, 400.);      // a window: the post pass leaves it open to the other place
      #endif
      #ifdef FAR
        outgoingLight = mix(mix(toned, uFog, .16), inkc, ln*.5);
      #endif
      #ifdef FACE
        outgoingLight = mix(outgoingLight, lit * mix(1.06, .8, smoothstep(.35,.75,wcShade)), .62); gInfo.w += 8.;   // small features: fine cutting only
      #endif
      #ifdef FLAG
        gInfo.w = 14.;                                             // an outline round the cloth, none between its stripes
      #endif
      #ifdef GRASS
        outgoingLight = wcBase * uTint; gInfo.w = 60.;            // no outline round every blade
      #endif
    `;
    const NOISE_GLSL = `
      float wcHash(vec2 p){ p = fract(p*vec2(.1031,.1130)); p += dot(p, p.yx+33.33); return fract((p.x+p.y)*p.x*7.31 + p.y*3.7); }
      float wcNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(wcHash(i),wcHash(i+vec2(1,0)),f.x), mix(wcHash(i+vec2(0,1)),wcHash(i+vec2(1,1)),f.x), f.y); }`;
    const uPitch = { value: 6 };
    /* The walker is two figures in one pose, flesh and bone, cut by one plane
       (xyz normal, w distance): flesh shows on the near side, bone beyond it.
       The portal and the regrowing are both just this plane moving. */
    const uFlag = { value: null };                         // the picture on the flag in chapter I
    const uCut = { value: new T.Vector4(0, 0, 0, 1) }, uEdge = { value: 0 }, uGate = { value: new T.Vector4(0, 0, 0, 1) };      // uGate: the same cut for what goes through whole: Caesar, the staff
    const ALL_FLESH = [0, 0, 0, 1], ALL_BONE = [0, 0, 0, -1];
    function inkMaterial(kind, part) {
      const m = new T.MeshLambertMaterial({ vertexColors: true, side: kind === 'two' || kind === 'flag' || kind === 'ear' || kind === 'far' || kind === 'grass' || kind === 'flat' || kind === 'sky' ? T.DoubleSide : T.FrontSide });
      m.defines = {};
      if (part && part !== 'whole') { m.defines.PART = part === 'bone' ? '-1.' : '1.'; if (part === 'bone') m.defines.FACE = ''; if (part === 'flesh') m.side = T.DoubleSide; }
      if (part === 'whole') m.defines.WHOLE = '';
      if (kind === 'portal' || kind === 'gate') { m.defines[kind.toUpperCase()] = ''; m.side = T.DoubleSide; }
      if (kind === 'ground') m.defines.GROUND = '';
      if (kind === 'far') m.defines.FAR = '';
      if (kind === 'face' || kind === 'ear') m.defines.FACE = '';
      if (kind === 'grass') m.defines.GRASS = '';
      if (kind === 'flag') m.defines.FLAG = '';
      if (kind === 'flat' || kind === 'sky') m.defines.FLAT = '';
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, U, { uFlag, uPitch, uCut, uEdge, uGate, uFogged: { value: kind === 'sky' ? 0 : 1 } });
        s.vertexShader = 'attribute float hc; varying float vH; varying vec3 vW;\n' + s.vertexShader
          .replace('#include <project_vertex>', `#include <project_vertex>
            vec4 wcP = vec4(transformed, 1.);
            #ifdef USE_INSTANCING
              wcP = instanceMatrix * wcP;
            #endif
            vW = (modelMatrix * wcP).xyz; vH = hc;`);
        s.fragmentShader = `layout(location = 1) out highp vec4 gInfo;
          varying float vH; varying vec3 vW;
          uniform float uTime, uPitch, uFogged; uniform vec3 uFog, uTint; uniform vec4 uGlow, uCut, uGate; uniform float uEdge; uniform sampler2D uFlag;` + NOISE_GLSL + '\n' + s.fragmentShader
          .replace('#include <color_fragment>', `vec3 wcBase = vColor.rgb; diffuseColor.rgb = vec3(1.);
            #ifdef FLAG
              wcBase = texture2D(uFlag, vColor.rg).rgb;               // here the vertex colour is a place on the cloth
            #endif
            #ifdef WHOLE
              if (dot(vW, uGate.xyz) > uGate.w) discard;
            #endif
            #ifdef PART
              float cut = (dot(vW, uCut.xyz) - uCut.w) * PART; if (cut > 0.) discard;
            #endif`)
          .replace(/vec3 outgoingLight = [^;]+;/, INK_FRAG);
      };
      m.customProgramCacheKey = () => 'ink-' + kind + (part || '');
      return m;
    }
    const M = { ink: inkMaterial('ink'), two: inkMaterial('two'), flat: inkMaterial('flat'), sky: inkMaterial('sky'), ground: inkMaterial('ground'), grass: inkMaterial('grass'), face: inkMaterial('face'), far: inkMaterial('far'), portal: inkMaterial('portal'), gate: inkMaterial('gate'), flag: inkMaterial('flag'), ear: inkMaterial('ear') };
    const F = { ink: inkMaterial('ink', 'flesh'), two: inkMaterial('two', 'flesh'), face: inkMaterial('face', 'flesh') }, BONE = inkMaterial('ink', 'bone'), WHOLE = { ink: inkMaterial('ink', 'whole'), two: inkMaterial('two', 'whole'), face: inkMaterial('face', 'whole'), ear: inkMaterial('ear', 'whole') };

    /* ==== the block cutter: many small shapes merged into one mesh ========== */
    const C = {
      ink: '#1d1510', bark: '#6b4a2b', wood: '#8a5a30', wood2: '#a8743e', brick: '#c79a62', brick2: '#b98850', brick3: '#d9b27a',
      stone: '#cfc3a4', stone2: '#b5a888', stone3: '#e2d8bd', copper: '#b8692f', copper2: '#d28a45', brass: '#c79a3b', gold: '#e9b43a',
      red: '#b5322a', red2: '#9c241f', blue: '#35609a', blue2: '#274a7d', green: '#3f7d4a', green2: '#34603a', leaf: '#5a7a36', leaf2: '#40622f',
      cream: '#f3e8cb', paper: '#f7eed6', skin: '#9a623c', skin2: '#b98058', skin3: '#6e4429', iron: '#555a5c', iron2: '#6f7678', hat: '#9a8350', hat2: '#4d3d22',
      jac: '#8b6cc0', jac2: '#a78ad4', flame: '#e2401f', flame2: '#f38a22', flame3: '#ffd451', trouser: '#5d5330', boot: '#4a3322', hair: '#1b1411',
    };
    const tmpC = new T.Color(), tmpM = new T.Matrix4(), tmpN = new T.Matrix3(), tmpQ = new T.Quaternion(), tmpV = V(0, 0, 0);
    class Block {
      constructor() { this.p = []; this.n = []; this.c = []; this.h = []; this.i = []; }
      /* geo + colour (hex, or a function of the vertex) + placement */
      add(geo, color, x = 0, y = 0, z = 0, o = {}) {
        const s = o.s === undefined ? 1 : o.s, sc = Array.isArray(s) ? V(...s) : V(s, s, s);
        tmpQ.setFromEuler(new T.Euler(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ'));
        const m = tmpM.compose(V(x, y, z), tmpQ, sc);
        if (o.m) m.premultiply(o.m);
        tmpN.getNormalMatrix(m);
        const P = geo.attributes.position, N = geo.attributes.normal, base = this.p.length / 3;
        for (let k = 0; k < P.count; k++) {
          const q = V(0, 0, 0).fromBufferAttribute(P, k), local = q.clone();
          q.applyMatrix4(m); this.p.push(q.x, q.y, q.z);
          const n = tmpV.fromBufferAttribute(N, k).applyMatrix3(tmpN).normalize(); this.n.push(n.x, n.y, n.z);
          tmpC.set(typeof color === 'function' ? color(local, k) : color); this.c.push(tmpC.r, tmpC.g, tmpC.b);
          this.h.push(q.y + 0.33 * q.x - 0.27 * q.z);
        }
        if (geo.index) for (let k = 0; k < geo.index.count; k++) this.i.push(base + geo.index.array[k]);
        else for (let k = 0; k < P.count; k++) this.i.push(base + k);
        return this;
      }
      geometry() {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
        g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
        g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
        g.setAttribute('hc', new T.Float32BufferAttribute(this.h, 1));
        g.setIndex(this.i);
        return g;
      }
      mesh(mat = M.ink, parent = scene, shadow = true) {
        const m = new T.Mesh(this.geometry(), mat);
        m.castShadow = shadow; m.receiveShadow = shadow; parent.add(m); return m;
      }
    }
    /* the primitives */
    const box = (w, h, d) => new T.BoxGeometry(w, h, d);
    const ball = (r, d = 14) => new T.SphereGeometry(r, d, Math.max(6, Math.round(d * 0.7)));
    const cyl = (a, b, h, n = 14) => new T.CylinderGeometry(a, b, h, n);
    const lathe = (pts, n = 22) => new T.LatheGeometry(pts.map((p) => new T.Vector2(p[0], p[1])), n);
    /* a lathe whose radius is pleated, for robes and curtains; sx, sz flatten it */
    function robeGeo(pts, folds, depth, n = 54) {
      const g = lathe(pts, n), P = g.attributes.position, top = pts[pts.length - 1][1], low = pts[0][1];
      for (let k = 0; k < P.count; k++) {
        const x = P.getX(k), y = P.getY(k), z = P.getZ(k), a = Math.atan2(z, x);
        const w = 1 + depth * Math.pow(clamp((top - y) / (top - low), 0, 1), 0.8) * Math.cos(a * folds + y * 0.8);
        P.setXYZ(k, x * w, y, z * w);
      }
      g.computeVertexNormals(); return g;
    }
    function lumpy(r, amount, seed, detail = 3) {
      const g = new T.IcosahedronGeometry(r, detail), P = g.attributes.position;
      for (let k = 0; k < P.count; k++) {
        const x = P.getX(k), y = P.getY(k), z = P.getZ(k), f = 2.6 / r;
        const w = 1 + amount * (noise(x * f + seed, y * f + z * f * 0.7) + noise(z * f - seed, y * f * 1.3 + x) - 1);
        P.setXYZ(k, x * w, y * w, z * w);
      }
      g.computeVertexNormals();
      // the icosahedron has no shared vertices: borrow round normals so it shades as one mass
      const N = g.attributes.normal;
      for (let k = 0; k < P.count; k++) {
        const q = V(P.getX(k), P.getY(k), P.getZ(k)).normalize().multiplyScalar(0.65).add(V(N.getX(k), N.getY(k), N.getZ(k)).multiplyScalar(0.5)).normalize();
        N.setXYZ(k, q.x, q.y, q.z);
      }
      return g;
    }
    /* a tube along points, one radius per point; also used, refilled every
       frame, for the walker's sleeves and trousers so that they bend like cloth */
    function fillTube(pos, nor, pts, rad, seg, ref) {
      const n = pts.length, t = V(0, 0, 0), side = V(0, 0, 0), up = V(0, 0, 0);
      let r = ref ? ref.clone() : null, o = 0;
      for (let k = 0; k < n; k++) {
        t.subVectors(pts[Math.min(n - 1, k + 1)], pts[Math.max(0, k - 1)]).normalize();
        if (!r) r = Math.abs(t.y) > 0.8 ? V(1, 0, 0) : V(0, 1, 0);
        side.crossVectors(t, r).normalize(); up.crossVectors(side, t).normalize(); r.copy(up);
        const slope = (rad[Math.min(n - 1, k + 1)] - rad[Math.max(0, k - 1)]) / Math.max(1e-4, pts[Math.min(n - 1, k + 1)].distanceTo(pts[Math.max(0, k - 1)]));
        for (let j = 0; j <= seg; j++) {
          const a = (j / seg) * TAU, c = Math.cos(a), s = Math.sin(a);
          const nx = side.x * c + up.x * s, ny = side.y * c + up.y * s, nz = side.z * c + up.z * s;
          pos[o] = pts[k].x + nx * rad[k]; pos[o + 1] = pts[k].y + ny * rad[k]; pos[o + 2] = pts[k].z + nz * rad[k];
          const l = 1 / Math.hypot(1, slope);
          nor[o] = (nx - t.x * slope) * l; nor[o + 1] = (ny - t.y * slope) * l; nor[o + 2] = (nz - t.z * slope) * l;
          o += 3;
        }
      }
    }
    function tubeIndex(n, seg) {
      const idx = [];
      for (let k = 0; k < n - 1; k++) for (let j = 0; j < seg; j++) {
        const a = k * (seg + 1) + j, b = a + seg + 1; idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
      return idx;
    }
    function tube(pts, rad, seg = 10) {
      pts = pts.map((p) => (p.isVector3 ? p : V(...p)));
      if (typeof rad === 'number') rad = pts.map(() => rad);
      const pos = new Float32Array(pts.length * (seg + 1) * 3), nor = new Float32Array(pos.length);
      fillTube(pos, nor, pts, rad, seg);
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3));
      g.setIndex(tubeIndex(pts.length, seg)); return g;
    }
    const curve = (pts, n = 24) => new T.CatmullRomCurve3(pts.map((p) => V(...p))).getPoints(n);
    /* real courses of bricks round a tapering tower; skip(a, y) leaves openings */
    function bricks(b, cx, cy, cz, r0, r1, h, rows, per, tones, skip) {
      b.add(cyl(r1 * 0.94, r0 * 0.94, h, 24), C.ink, cx, cy + h / 2, cz);
      const R = rng(rows * 97 + per), bh = h / rows;
      for (let j = 0; j < rows; j++) {
        const y = (j + 0.5) * bh, r = mix(r0, r1, y / h), w = (TAU * r) / per;
        for (let k = 0; k < per; k++) {
          const a = ((k + (j % 2) * 0.5) / per) * TAU;
          if (skip && skip(Math.atan2(Math.sin(a), Math.cos(a)), y)) continue;
          b.add(box(w * 0.93, bh * 0.9, 0.16 * r), tones[Math.floor(R() * tones.length)], cx + Math.sin(a) * r * 0.97, cy + y, cz + Math.cos(a) * r * 0.97, { ry: a });
        }
      }
    }
    /* an open book: two swelling pages on boards */
    function book(b, x, y, z, s, o) {
      const m = new T.Matrix4().compose(V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')), V(s, s, s));
      b.add(box(1.26, 0.04, 0.86), C.red2, 0, 0, 0, { m });
      for (const d of [-1, 1]) {
        b.add(tube([[d * 0.02, 0.0, -0.4], [d * 0.02, 0.0, 0.4]], 0.05, 6), C.cream, 0, 0.03, 0, { m });
        b.add(box(0.58, 0.09, 0.8), C.paper, d * 0.3, 0.06, 0, { m, rz: -d * 0.09 });
        for (let k = 0; k < 7; k++) b.add(box(0.42, 0.012, 0.026), k === 0 ? C.red : C.ink, d * 0.3, 0.112, -0.28 + k * 0.09, { m, rz: -d * 0.09 });
      }
    }
    function pile(b, x, y, z, n, seed, s = 1) {
      const R = rng(seed), tones = [C.red2, C.blue2, C.green2, C.wood, C.brass];
      for (let k = 0; k < n; k++) {
        const h = (0.09 + R() * 0.06) * s, w = (0.5 + R() * 0.16) * s, ry = (R() - 0.5) * 0.7;
        b.add(box(w, h, 0.4 * s), tones[Math.floor(R() * 5)], x, y + h / 2, z, { ry });
        b.add(box(w * 0.95, h * 0.68, 0.4 * s), C.cream, x + Math.sin(ry) * 0.012, y + h / 2, z + 0.012 * s, { ry });
        y += h;
      }
      return y;
    }
    function flask(b, x, y, z, s, liquid, body = '#b9cbb8') {
      b.add(lathe([[0, 0], [0.2, 0.01], [0.27, 0.12], [0.24, 0.2], [0.09, 0.42], [0.065, 0.62], [0.1, 0.66]], 18), (p) => (p.y < 0.24 ? liquid : body), x, y, z, { s });
    }
    const pot = (b, x, y, z, s, c = C.brass) => {
      b.add(lathe([[0, 0], [0.16, 0], [0.25, 0.14], [0.22, 0.29], [0.17, 0.25], [0.22, 0.39], [0.18, 0.39], [0.13, 0.32], [0, 0.32]], 18), c, x, y, z, { s });
      b.add(cyl(0.15, 0.15, 0.02, 16), C.ink, x, y + 0.35 * s, z, { s });
    };

    /* robed people. arms are given as hand positions; lookY turns the head */
    function person(b, o) {
      const m = new T.Matrix4().compose(V(o.x, o.y, o.z), new T.Quaternion().setFromEuler(new T.Euler(0, o.ry || 0, 0)), V(o.s || 1, o.s || 1, o.s || 1));
      const at = (g, c, x, y, z, q = {}) => b.add(g, c, x, y, z, Object.assign({ m }, q));
      const sit = o.sit ? 0.42 : 0, sh = 1.38 - sit;
      if (o.sit) {                                   // seated: lap, then the robe falling over the knees
        at(robeGeo([[0.19, 0], [0.27, 0.1], [0.27, 0.45], [0.24, 0.62], [0.17, 0.95], [0.08, 1.02]], 7, 0.05), o.robe, 0, 0.02, 0);
        for (const d of [-1, 1]) at(tube(curve([[0, 0.5, d * 0.13], [0.36, 0.55, d * 0.15], [0.52, 0.42, d * 0.15], [0.55, 0.06, d * 0.16]], 14), [...Array(15)].map((_, k) => 0.15 + k * 0.002), 12), o.robe, 0, 0, 0);
        for (const d of [-1, 1]) at(ball(0.09, 10), o.skin || C.skin2, 0.66, 0.03, d * 0.16, { s: [1.5, 0.6, 0.8] });
      } else at(robeGeo([[0.36, 0], [0.33, 0.25], [0.25, 0.7], [0.2, 0.98], [0.23, 1.22], [0.18, 1.4], [0.07, 1.46]], 9, 0.09), o.robe, 0, 0, 0, { s: [0.86, 1, 1.05] });
      if (!o.sit) at(lathe([[0.205, 0], [0.222, 0.03], [0.205, 0.06]], 20), o.belt || C.wood, 0, 0.95, 0, { s: [0.86, 1, 1.05] });
      o.hands.forEach((h, k) => {
        const z = k ? -0.2 : 0.2, S = V(0, sh - 0.04, z), H = V(...h);
        const E = S.clone().lerp(H, 0.5).add(V(-0.05, -0.16, z * 0.6));
        at(tube(curve([S.toArray(), E.toArray(), H.toArray()], 12), [...Array(13)].map((_, j) => 0.085 + 0.045 * Math.pow(j / 12, 2)), 12), o.robe, 0, 0, 0);
        at(ball(0.062, 10), o.skin || C.skin2, h[0] + (H.x - E.x) * 0.12, h[1] + (H.y - E.y) * 0.12, h[2] + (H.z - E.z) * 0.12);
      });
      const hy = sh + 0.27, ry = o.look || 0;
      at(cyl(0.06, 0.07, 0.14, 10), o.skin || C.skin2, 0, sh + 0.08, 0);
      if (o.sunHead) {
        at(ball(0.2, 20), C.gold, 0, hy + 0.04, 0);
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * TAU, L = k % 2 ? 0.17 : 0.27;
          at(new T.ConeGeometry(0.045, L, 5), k % 2 ? C.flame2 : C.gold, 0.02, hy + 0.04 + Math.sin(a) * (0.19 + L / 2), Math.cos(a) * (0.19 + L / 2), { rx: Math.PI / 2 - a });
        }
        for (const d of [-1, 1]) at(ball(0.026, 8), C.ink, 0.185, hy + 0.09, d * 0.075);
        at(ball(0.035, 8), C.flame2, 0.205, hy + 0.03, 0, { s: [1, 1.4, 0.8] });
        at(tube(curve([[0.175, -0.03, -0.09], [0.19, -0.075, 0], [0.175, -0.03, 0.09]], 8), 0.012, 6), C.red2, 0, hy, 0);
        return;
      }
      const hm = m.clone().multiply(new T.Matrix4().makeRotationY(ry).setPosition(0, hy, 0));
      const hd = (g, c, x, y, z, q = {}) => b.add(g, c, x, y, z, Object.assign({ m: hm }, q));
      hd(ball(0.145, 18), o.skin || C.skin2, 0, 0, 0, { s: [1, 1.18, 0.88] });
      hd(new T.ConeGeometry(0.03, 0.085, 6), o.skin || C.skin2, 0.15, -0.01, 0, { rz: -0.5 });
      for (const d of [-1, 1]) { hd(ball(0.017, 8), C.ink, 0.128, 0.03, d * 0.05); hd(box(0.02, 0.013, 0.055), o.beard || C.hair, 0.137, 0.065, d * 0.052); }
      if (o.beard) {
        hd(lathe([[0, -0.36 * (o.long || 1)], [0.05, -0.3 * (o.long || 1)], [0.11, -0.12], [0.13, -0.02], [0.1, 0.02], [0, 0.02]], 16), o.beard, 0.045, -0.03, 0, { s: [0.9, 1, 0.92] });
        hd(box(0.03, 0.02, 0.1), o.beard, 0.148, -0.05, 0);
      }
      if (o.hood === 'cap') { hd(ball(0.16, 18), o.cap, -0.012, 0.075, 0, { s: [1.08, 0.72, 1.02] }); hd(lathe([[0.155, 0], [0.175, 0.03], [0.155, 0.06]], 18), o.cap, -0.012, 0.045, 0); }
      else if (o.hood === 'veil') {
        hd(new T.SphereGeometry(0.175, 20, 12, 0, TAU, 0, Math.PI * 0.62), o.cap, -0.035, 0.02, 0, { s: [1, 1.12, 0.98], rz: 0.5 });
        hd(robeGeo([[0.2, -0.42], [0.18, -0.2], [0.165, 0.02], [0.12, 0.1]], 8, 0.08, 40), o.cap, -0.075, 0.0, 0, { s: [0.62, 1, 1] });
      } else hd(ball(0.155, 18), o.cap || C.hair, -0.03, 0.045, 0, { s: [1, 1.05, 0.98] });
      if (o.bun) hd(ball(0.08, 12), o.cap || C.hair, -0.17, 0.06, 0);
    }

    /* trees */
    function tree(b, x, z, s, tones, seed) {
      const y = land(x, z) - 0.05, R = rng(seed + 11);
      b.add(tube(curve([[0, 0, 0], [0.06, 0.8, 0.02], [-0.05, 1.6, 0], [0.05, 2.3, 0]], 10), [...Array(11)].map((_, k) => 0.24 - k * 0.013 + (k === 0 ? 0.12 : 0)), 9), C.bark, x, y, z, { s });
      for (let k = 0; k < 4; k++) {
        const a = k * 1.7 + R();
        b.add(tube(curve([[0, 1.3 + k * 0.14, 0], [Math.cos(a) * 0.5, 1.9 + k * 0.1, Math.sin(a) * 0.4], [Math.cos(a) * 0.95, 2.4, Math.sin(a) * 0.7]], 6), [0.1, 0.09, 0.08, 0.07, 0.06, 0.05, 0.04], 7), C.bark, x, y, z, { s });
      }
      for (let k = 0; k < 7; k++) {
        const a = (k / 6) * TAU + R(), r = k === 6 ? 0 : 0.95;
        b.add(lumpy(0.72 + R() * 0.25, 0.42, seed + k * 3, 3), tones[k % tones.length], x + Math.cos(a) * r * s, y + (2.75 + (k === 6 ? 0.65 : R() * 0.45)) * s, z + Math.sin(a) * r * 0.75 * s, { s: s });
      }
    }
    function cypress(b, x, z, s) {
      const y = land(x, z) - 0.05;
      b.add(lathe([[0, 0.2], [0.26, 0.35], [0.34, 0.9], [0.22, 1.7], [0, 2.6]], 12), C.green2, x, y, z, { s });
      b.add(cyl(0.06, 0.08, 0.4, 7), C.bark, x, y + 0.15 * s, z, { s });
    }
    function castle(b, x, z, s) {
      const y = land(x, z) - 0.4, tower = (dx, dz, r, h, roof) => {
        b.add(cyl(r, r * 1.06, h, 14), C.stone3, x + dx * s, y + (h / 2) * s, z + dz * s, { s });
        b.add(cyl(r * 1.22, r * 1.05, 0.22, 14), C.stone, x + dx * s, y + h * s, z + dz * s, { s });
        if (roof) b.add(new T.ConeGeometry(r * 1.35, r * 3, 14), C.red, x + dx * s, y + (h + 0.1 + r * 1.5) * s, z + dz * s, { s });
        for (let k = 0; k < 2; k++) b.add(box(0.1, 0.28, 0.1), C.ink, x + dx * s, y + h * (0.55 + k * 0.25) * s, z + (dz + r) * s, { s });
      };
      tower(-2.6, 0, 0.42, 2.6, 1); tower(-1.3, -0.4, 0.5, 3.6, 1); tower(0, 0.2, 0.62, 3.0, 0); tower(0.4, -0.6, 0.45, 4.5, 1); tower(1.6, 0, 0.45, 2.9, 1); tower(2.7, -0.2, 0.55, 3.7, 1);
      b.add(box(5.3, 1.7, 0.5), C.stone3, x, y + 0.85 * s, z, { s });
      for (let k = 0; k < 13; k++) b.add(box(0.2, 0.2, 0.54), C.stone, x + (-2.5 + k * 0.42) * s, y + 1.78 * s, z, { s });
      b.add(cyl(0.34, 0.34, 0.1, 16), C.ink, x + 0.9 * s, y + 0.62 * s, z + 0.24 * s, { s, rx: Math.PI / 2 });
      b.add(box(0.68, 0.7, 0.1), C.ink, x + 0.9 * s, y + 0.3 * s, z + 0.24 * s, { s });
    }
    /* fires and smoke: flat cut-paper shapes, moved every frame */
    const fires = [], puffs = [];
    const flameGeo = (c) => new Block().add(lathe([[0, 0], [0.16, 0.06], [0.2, 0.2], [0.13, 0.42], [0.05, 0.66], [0, 0.85]], 10), c).geometry();
    const FG = [flameGeo(C.flame), flameGeo(C.flame2), flameGeo(C.flame3)];
    function fire(x, y, z, s, glow = 1) {
      const g = new T.Group(); g.position.set(x, y, z); g.scale.setScalar(s); scene.add(g);
      const R = rng(Math.round(x * 31) + 7);
      for (let k = 0; k < 9; k++) {
        const t = k < 5 ? 0 : k < 8 ? 1 : 2, m = new T.Mesh(FG[t], M.flat);
        m.position.set((R() - 0.5) * (0.62 - t * 0.2), 0, (R() - 0.5) * 0.3 + t * 0.12);
        m.userData = { h: [1.15, 0.85, 0.55][t] * (0.75 + R() * 0.5), p: R() * TAU, f: 5 + R() * 4 }; g.add(m);
      }
      fires.push({ g, x, y: y + 0.4 * s, z, glow });
    }
    const PG = new Block().add(lumpy(0.3, 0.3, 4, 2), C.cream).geometry();
    function smoke(x, y, z, s, n = 6) {
      for (let k = 0; k < n; k++) { const m = new T.Mesh(PG, M.ink); scene.add(m); puffs.push({ m, x, y, z, s, o: k / n }); }
    }
    /* roman numerals cut into a milestone at every chapter */
    const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
    function milestone(b, x, z, n) {
      const y = land(x, z) - 0.06, txt = ROMAN[n], w = { I: 0.075, V: 0.16, X: 0.16 }, d = 0.275;
      // a squat waymark with a pointed cap, painted red at the top like a trail post
      const post = (r0, r1, h, c, up) => b.add(new T.CylinderGeometry(r1, r0, h, 4, 1).toNonIndexed(), c, x, y + up, z, { ry: Math.PI / 4 });
      post(0.42, 0.36, 1.15, C.stone, 0.57); post(0.5, 0.5, 0.12, C.stone2, 0.06); post(0.44, 0.44, 0.09, C.stone3, 1.17); post(0.42, 0.0, 0.3, C.red, 1.36);
      let tw = 0; for (const c of txt) tw += w[c]; let px = x - tw / 2;
      for (const c of txt) {
        const cx = px + w[c] / 2; px += w[c];
        const bar = (dx, rz) => b.add(box(0.035, 0.27, 0.03), C.red2, cx + dx, y + 0.72, z + d, { rz });
        if (c === 'I') bar(0, 0); else if (c === 'V') { bar(-0.036, 0.26); bar(0.036, -0.26); } else { bar(0, 0.44); bar(0, -0.44); }
      }
    }

    /* ==== the ground, river and far country ================================= */
    const END = SPACING * 9;
    (function ground() {
      const zs = []; for (let z = 15; z > -7; z -= 0.55) zs.push(z); for (let z = -7; z > -58; z -= 1.15) zs.push(z);
      const x0 = -40, x1 = END + 45, nx = Math.round((x1 - x0) / 0.6), p = [], h = [], idx = [], col = [];
      for (const z of zs) for (let i = 0; i <= nx; i++) {
        const x = mix(x0, x1, i / nx), y = land(x, z); p.push(x, y, z); col.push(1, 1, 1);
        h.push(z * 0.55 + y * 1.5 + 0.7 * noise(x * 0.3, z * 0.3));       // strokes follow the contours
      }
      for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setAttribute('hc', new T.Float32BufferAttribute(h, 1));
      g.setIndex(idx); g.computeVertexNormals();
      const m = new T.Mesh(g, M.ground); m.receiveShadow = true; scene.add(m);

      // mountains, in two blue ranges
      const b = new Block();
      [[-66, 9.5, '#2467b0', 3], [-92, 17, '#4a8fd0', 9]].forEach(([z0, H, c, seed]) => {
        const gx = 110, gz = 9, P = [], I = [];
        for (let j = 0; j <= gz; j++) for (let i = 0; i <= gx; i++) {
          const x = -110 + i * 3.4, t = j / gz, tent = 1 - Math.abs(t * 2 - 1);
          const peak = 0.45 + 0.9 * Math.pow(noise(i * 0.21 + seed, 2.5), 1.4) + 0.32 * (noise(i * 0.8 + seed, j * 0.7) - 0.5);
          P.push(x + (hash(i, j + seed) - 0.5) * 1.6, tent * H * peak - 1, z0 - t * 22 + 11);
        }
        for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) { const a = j * (gx + 1) + i, d = a + gx + 1; I.push(a, d, a + 1, d, d + 1, a + 1); }
        const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(P, 3)); q.setIndex(I);
        const f = q.toNonIndexed(); f.computeVertexNormals();
        // face up whatever the winding
        const N = f.attributes.normal; for (let k = 0; k < N.count; k++) if (N.getY(k) < 0) N.setXYZ(k, -N.getX(k), -N.getY(k), -N.getZ(k));
        b.add(f, (v) => (v.y > H * 0.86 ? C.cream : c));
      });
      const mt = b.mesh(M.far, scene, false); mt.frustumCulled = false;

      // the river
      const w = new Block();
      const wp = [], wi = [];
      for (let j = 0; j <= 80; j++) { const z = 15 - j; for (const d of [-3.6, 3.6]) wp.push(riverX(z) + d, z > -40 ? -0.62 : -0.62 + (-40 - z) * 0.25, z); }
      for (let j = 0; j < 80; j++) { const a = j * 2; wi.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
      const wg = new T.BufferGeometry(); wg.setAttribute('position', new T.Float32BufferAttribute(wp, 3)); wg.setIndex(wi); wg.computeVertexNormals();
      w.add(wg, '#5f93b8').mesh(M.ink, scene, false);
      for (let k = 0; k < 40; k++) {
        const z = 9 - k * 0.8, x = riverX(z) + (hash(k, 3) - 0.5) * 3.4;
        w.add(tube(curve([[-0.45, 0, 0], [-0.15, 0.0, 0.05], [0.15, 0, -0.04], [0.45, 0, 0]], 8), [0, 0.01, 0.018, 0.02, 0.02, 0.02, 0.018, 0.01, 0], 5), k % 3 ? C.cream : C.blue2, x, -0.6, z);
      }
      w.mesh(M.ink, scene, false);
    })();

    /* the bridge */
    (function bridge() {
      const b = new Block(), n = 26, R = rng(5);
      for (let k = 0; k < n; k++) {
        const x = RIVER + riverX(0) - RIVER - 5 + (k + 0.5) * (10 / n), y = roadY(x), z = roadZ(x), tilt = Math.atan2(roadY(x + 0.1) - roadY(x - 0.1), 0.2), ry = -Math.atan(roadSlope(x));
        const c = [C.stone, C.stone3, C.stone2][Math.floor(R() * 3)];
        b.add(box(10 / n + 0.01, 0.16, 2.1), '#d8b27a', x, y - 0.09, z, { rz: tilt, ry });
        for (const d of [-1, 1]) {
          const under = 0.1 + 1.55 * Math.sqrt(Math.max(0, 1 - Math.pow((x - riverX(0)) / 2.4, 2))) * (Math.abs(x - riverX(0)) < 2.4 ? 1 : 0);
          const top = y + 0.3, bot = Math.abs(x - riverX(0)) < 2.4 ? Math.min(y - 0.22, -0.95 + under) : -1.2;
          b.add(box(10 / n * 0.95, top - bot, 0.22), c, x, (top + bot) / 2, z + d * 1.12, { ry });
          b.add(box(10 / n + 0.02, 0.1, 0.34), C.stone3, x, top + 0.03, z + d * 1.12, { ry, rz: tilt });
        }
      }
      b.mesh();
    })();

    /* ==== the ten stopping places =========================================== */
    const SX = (i) => i * SPACING;
    const place = (i, dx, dz) => { const x = SX(i) + dx; return [x, land(x, roadZ(x) + dz), roadZ(x) + dz]; };
    const movers = [];                                     // fn(t) run every frame

    (function start() {                                    // 0: the signpost under the oak
      const b = new Block(), [x, y, z] = place(0, 2.0, -2.5);
      b.add(tube([[0, -0.1, 0], [0.03, 1.2, 0], [0, 2.7, 0]], [0.1, 0.085, 0.075], 9), C.wood, x, y, z);
      [[2.35, 1, C.red], [1.9, -1, C.cream], [1.45, 1, C.wood2]].forEach(([h, d, c], k) => {
        const s = new T.Shape(); s.moveTo(-0.55, -0.15); s.lineTo(0.55, -0.15); s.lineTo(0.78, 0); s.lineTo(0.55, 0.15); s.lineTo(-0.55, 0.15); s.closePath();
        b.add(new T.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false }), c, x + d * 0.3, y + h, z + 0.09, { ry: d < 0 ? Math.PI : 0, rz: k === 1 ? 0.05 : -0.04 });
        for (let j = 0; j < 4; j++) b.add(box(0.13, 0.025, 0.02), k === 1 ? C.red2 : C.ink, x + d * 0.3 - 0.32 + j * 0.2, y + h, z + (d < 0 ? 0.1 : 0.17));
      });
      tree(b, SX(0) - 3.6, roadZ(-3.6) - 4.2, 1.35, [C.leaf, C.leaf2, '#6d8a3e'], 3);
      tree(b, SX(0) + 6.6, roadZ(6.6) - 7.5, 1.1, [C.leaf2, C.leaf], 21);
      lamb(b, SX(0) + 3.9, -3.8, 0.5); lamb(b, SX(0) + 5.0, -4.9, 2.6);
      b.mesh();
    })();
    function lamb(b, x, dz, ry) {
      const z = roadZ(x) + dz, y = land(x, z), m = new T.Matrix4().makeRotationY(ry).setPosition(x, y, z);
      b.add(lumpy(0.3, 0.3, 8, 3), C.cream, 0, 0.42, 0, { m, s: [1.35, 0.95, 0.9] });
      b.add(ball(0.11, 10), '#d8c8a4', 0.45, 0.56, 0, { m, s: [1.35, 1, 0.85] });
      for (const [i, j] of [[-0.2, -0.12], [-0.2, 0.12], [0.22, -0.12], [0.22, 0.12]]) b.add(cyl(0.03, 0.03, 0.3, 6), C.ink, i, 0.14, j, { m });
    }

    (function about() {                                    // I: home: jacarandas, balancing rocks, Great Zimbabwe
      const b = new Block();
      const [tx, ty, tz] = place(1, 2.6, -6.2);
      bricks(b, tx, ty - 0.1, tz, 1.25, 0.8, 3.0, 15, 22, [C.stone, C.stone2, C.stone3]);
      for (let k = 0; k < 17; k++) { const x = tx - 4.4 + k * 0.52, z = tz + 1.0 + 0.5 * Math.sin(k * 0.4), y = land(x, z); if (Math.abs(x - tx) < 1.1) continue; for (let j = 0; j < 5; j++) b.add(box(0.5, 0.2, 0.42), [C.stone, C.stone2, C.stone3][(k + j * 2) % 3], x + (j % 2) * 0.2, y + 0.08 + j * 0.21, z); }
      const [rx, ry, rz] = place(1, 1.7, -2.7);
      b.add(lumpy(0.75, 0.22, 2, 3), C.stone2, rx, ry + 0.4, rz, { s: [1.15, 0.8, 0.85] });
      b.add(lumpy(0.55, 0.22, 7, 3), '#c2ab86', rx + 0.12, ry + 1.38, rz, { s: [1, 0.95, 0.9], rz: 0.2 });
      b.add(lumpy(0.52, 0.2, 13, 3), C.stone, rx - 0.08, ry + 2.15, rz, { s: [1.35, 0.72, 0.95], rz: -0.12 });
      tree(b, SX(1) - 2.6, roadZ(SX(1) - 2.6) - 3.6, 1.2, [C.jac, C.jac2, '#7a5bb0'], 40);
      tree(b, SX(1) + 5.6, roadZ(SX(1) + 5.6) - 4.6, 1.3, [C.jac2, C.jac], 47);
      const R = rng(9);
      for (let k = 0; k < 90; k++) { const a = R() * TAU, r = Math.sqrt(R()) * 2.6, cx = SX(1) + (k % 2 ? -2.6 : 5.6), x = cx + Math.cos(a) * r, z = roadZ(cx) - 3.8 + Math.sin(a) * r * 0.8; b.add(ball(0.06, 6), k % 3 ? C.jac : C.jac2, x, land(x, z) + 0.02, z, { s: [1, 0.4, 1] }); }
      milestone(b, SX(1) - 1.4, roadZ(SX(1) - 1.4) - 1.6, 1);
      b.mesh();
      const [fx, fy, fz] = place(1, -1.72, -2.2); flag(fx, fy, fz);
    })();

    (function building() {                                 // II: the athanor
      const b = new Block(), [x, y, z] = place(2, 2.2, -4.2);
      bricks(b, x, y - 0.1, z, 1.35, 0.92, 3.3, 17, 20, [C.brick, C.brick2, C.brick3, C.brick], (a, h) => Math.abs(a) < 0.52 && h > 0.35 && h < 1.25 + 0.4 * Math.cos(a * 2.6));
      b.add(new T.SphereGeometry(1.0, 26, 10, 0, TAU, 0, Math.PI / 2), C.copper2, x, y + 3.15, z, { s: [1, 0.8, 1] });
      b.add(lathe([[1.0, 0], [1.1, 0.05], [1.0, 0.14]], 26), C.copper, x, y + 3.12, z);
      b.add(cyl(0.12, 0.2, 0.7, 12), C.copper, x, y + 4.15, z);
      for (let k = 0; k <= 12; k++) { const a = (k / 12) * Math.PI; b.add(box(0.2, 0.27, 0.36), k % 2 ? C.brick3 : C.brick2, x - Math.cos(a) * 0.68, y + 0.95 + Math.sin(a) * 0.62, z + 1.18, { rz: Math.PI / 2 - a }); }
      b.add(box(2.1, 0.2, 0.9), C.stone, x, y + 0.08, z + 1.3);
      // the worm: a coiled pipe down into a jar
      const pts = [[0.1, 4.45, 0]]; for (let k = 0; k <= 60; k++) { const a = k * 0.5; pts.push([1.75 + 0.24 * Math.cos(a), 3.9 - k * 0.045, 0.6 + 0.24 * Math.sin(a)]); }
      b.add(tube(curve(pts, 200), 0.055, 7), C.copper2, x, y, z);
      pot(b, x + 1.75, y - 0.02, z + 0.6, 2.4, C.brass);
      pot(b, x - 1.65, y - 0.02, z + 1.1, 1.5, C.copper); pot(b, x - 1.25, y - 0.02, z + 1.75, 1.0, C.brass);
      for (let k = 0; k < 6; k++) b.add(cyl(0.09, 0.09, 1.0, 8), k % 2 ? C.wood : C.bark, x + 2.35 + (k % 3) * 0.2, y + 0.09 + Math.floor(k / 3) * 0.17, z + 1.7, { rx: Math.PI / 2 });
      milestone(b, SX(2) - 1.4, roadZ(SX(2) - 1.4) - 1.6, 2);
      cypress(b, x - 3.4, z - 1.4, 1.2); cypress(b, x + 4.3, z - 2, 1.4);
      b.mesh();
      fire(x, y + 0.36, z + 1.02, 1.05); smoke(x, y + 4.5, z, 1.1, 7);
    })();
    /* the flag of Zimbabwe, painted once and hung as cloth */
    function flagPicture() {
      const c = document.createElement('canvas'), W = c.width = 1024, H = c.height = 512, g = c.getContext('2d'), black = '#1d1510', red = '#c8281e', gold = '#f6c51f', green = '#2c7a35';
      const shape = (fill, pts, line) => { g.beginPath(); pts.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fillStyle = fill; g.fill(); if (line) { g.lineWidth = line; g.strokeStyle = black; g.lineJoin = 'round'; g.stroke(); } };
      [green, gold, red, black, red, gold, green].forEach((k, n) => { g.fillStyle = k; g.fillRect(0, (n * H) / 7, W, H / 7 + 1); });
      shape(black, [[0, 0], [W * 0.433, H / 2], [0, H]]); shape('#f8f1dc', [[0, 30], [W * 0.433 - 52, H / 2], [0, H - 30]]);
      const sx = 136, sy = H / 2, star = []; for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, q = k % 2 ? 46 : 120; star.push([sx + Math.cos(a) * q, sy + Math.sin(a) * q]); } shape(red, star, 3);
      // the soapstone bird of Great Zimbabwe, on its pedestal, looking to the hoist
      g.save(); g.translate(sx, sy + 4); g.beginPath();
      g.moveTo(-40, -58); g.quadraticCurveTo(-30, -76, -10, -74); g.quadraticCurveTo(8, -72, 8, -52); g.quadraticCurveTo(8, -34, 22, -18); g.quadraticCurveTo(38, 4, 36, 50); g.lineTo(20, 50); g.lineTo(14, 32);
      g.lineTo(8, 34); g.lineTo(8, 50); g.lineTo(-10, 50); g.lineTo(-8, 30); g.quadraticCurveTo(-26, 14, -22, -12); g.quadraticCurveTo(-18, -34, -20, -48); g.lineTo(-38, -46); g.closePath();
      g.fillStyle = gold; g.fill(); g.lineWidth = 5; g.lineJoin = 'round'; g.strokeStyle = black; g.stroke();
      g.beginPath(); g.moveTo(4, -22); g.quadraticCurveTo(20, 4, 22, 36); g.lineWidth = 4; g.stroke(); g.beginPath(); g.arc(-14, -60, 4, 0, TAU); g.fillStyle = black; g.fill();
      g.restore(); shape(gold, [[sx - 34, sy + 54], [sx + 42, sy + 54], [sx + 36, sy + 70], [sx - 28, sy + 70]], 5);
      const t = new T.CanvasTexture(c); t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t;
    }
    function flag(x, y, z) {
      uFlag.value = flagPicture();
      const p = new Block(), TOP = 3.4, W = 1.16, H = 0.58, NX = 26, NY = 10;
      p.add(tube([[0, -0.15, 0], [0.025, 1.0, 0], [-0.01, 2.0, 0], [0, TOP, 0]], [0.062, 0.055, 0.047, 0.042], 9), C.wood, x, y, z); p.add(ball(0.068, 10), C.wood2, x, y + TOP + 0.03, z);
      for (const h of [TOP - 0.1, TOP - 0.08 - H]) p.add(new T.TorusGeometry(0.052, 0.014, 5, 12), C.cream, x, y + h, z, { rx: Math.PI / 2 });
      p.mesh();
      const g = new T.BufferGeometry(), pos = new Float32Array((NX + 1) * (NY + 1) * 3), at = [], hc = [], I = [];
      for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const u = i / NX, v = j / NY; at.push(u, 1 - v, 0); hc.push(u * W + 0.3 * v * H); if (i < NX && j < NY) { const a = j * (NX + 1) + i, b = a + NX + 1; I.push(a, b, a + 1, b, b + 1, a + 1); } }
      g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(at, 3)); g.setAttribute('hc', new T.Float32BufferAttribute(hc, 1)); g.setIndex(I);
      const m = new T.Mesh(g, M.flag); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.position.set(x + 0.045, y + TOP - 0.09, z); scene.add(m);
      movers.push((t) => {
        m.visible = Math.abs(x - cam.x) < 22; if (!m.visible) return;
        const gust = 0.8 + 0.2 * Math.sin(t * 0.37) + 0.12 * Math.sin(t * 0.83 + 1);          // the wind comes and goes
        for (let j = 0, o = 0; j <= NY; j++) for (let i = 0; i <= NX; i++, o += 3) {
          const u = i / NX, v = j / NY, free = Math.pow(u, 0.8), a = u * 7.2 - t * 2.3 + v * 0.9;     // held at the post, freer towards the fly
          pos[o] = u * W * (0.93 + 0.04 * gust) - 0.025 * free * Math.sin(a * 2); pos[o + 1] = -v * H - (0.2 - 0.1 * gust) * u * u + 0.022 * free * Math.sin(a * 0.8 + 1);
          pos[o + 2] = (0.115 * Math.sin(a) + 0.03 * Math.sin(u * 13 - t * 3.7 - v * 1.6)) * free * gust + 0.1 * u;
        }
        g.attributes.position.needsUpdate = true; g.computeVertexNormals();
      });
    }

    (function projects() {                                 // III: the alembic on its stove
      const b = new Block(), [x, y, z] = place(3, 2.1, -3.7);
      const R = rng(3);
      b.add(box(2.1, 1.1, 1.4), C.ink, x, y + 0.5, z);
      for (let j = 0; j < 6; j++) for (let k = 0; k < 6; k++) {
        const bx = x - 1.08 + (k + (j % 2) * 0.5) * 0.4, by = y + 0.1 + j * 0.19;
        if (Math.abs(bx - x) < 0.44 && j < 4) continue;
        b.add(box(0.37, 0.165, 0.2), [C.brick, C.brick2, C.brick3][Math.floor(R() * 3)], Math.min(bx, x + 1.0), by, z + 0.72);
        if (k < 4) for (const d of [-1, 1]) b.add(box(0.2, 0.165, 0.33), [C.brick, C.brick2][k % 2], x + d * 1.07, by, z - 0.5 + (k + (j % 2) * 0.4) * 0.35);
      }
      b.add(box(2.45, 0.14, 1.75), C.stone, x, y + 1.23, z);
      b.add(lathe([[0, 0], [0.45, 0], [0.62, 0.1], [0.92, 0.55], [0.9, 0.95], [0.6, 1.35], [0.34, 1.7], [0.3, 2.05], [0.46, 2.32], [0.42, 2.36], [0, 2.38]], 32), C.copper2, x, y + 1.3, z);
      b.add(lathe([[0.93, 0], [0.97, 0.05], [0.93, 0.1]], 32), C.brass, x, y + 1.98, z);
      b.add(lathe([[0.31, 0], [0.38, 0.05], [0.31, 0.1]], 24), C.brass, x, y + 3.02, z);
      const beak = curve([[0, 2.36, 0], [0.12, 2.95, 0.1], [0.8, 3.1, 0.35], [1.4, 2.6, 0.7], [1.52, 1.6, 0.9]], 30);
      b.add(tube(beak, beak.map((_, k) => 0.15 - k * 0.0032), 10), C.copper, x, y + 1.3, z);
      b.add(cyl(0.3, 0.36, 0.5, 14), C.wood, x + 1.62, y + 0.2, z + 0.95);
      flask(b, x + 1.55, y + 0.45, z + 0.93, 1.35, C.red); flask(b, x - 1.5, y, z + 1.25, 1.25, C.red2); flask(b, x - 0.75, y, z + 1.55, 0.9, C.blue);
      milestone(b, SX(3) - 1.4, roadZ(SX(3) - 1.4) - 1.6, 3);
      tree(b, x - 3.7, z - 1.6, 1.15, [C.leaf, '#6d8a3e'], 61); cypress(b, x + 3.9, z - 1.6, 1.3);
      b.mesh();
      fire(x, y + 0.05, z + 0.62, 0.72);
      const drop = new Block().add(ball(0.06, 8), C.red).mesh(M.flat, scene, false);
      movers.push((t) => { const f = (t * 0.8) % 1; drop.position.set(x + 1.53, y + 2.85 - f * f * 1.5, z + 0.92); drop.scale.set(1, 1.5, 1); });
    })();

    (function education() {                                // IV: the sun-headed sage
      const b = new Block(), [x, y, z] = place(4, 2.3, -4.2);
      b.add(new T.SphereGeometry(2.3, 30, 10, 0, TAU, 0, Math.PI / 2), C.leaf, x, y - 0.12, z, { s: [1, 0.32, 0.8] });
      const g = y + 0.6;                          // the sage faces the road and a little to the walker
      const m = new T.Matrix4().makeRotationY(-Math.PI / 2 - 0.35 + 0).setPosition(x, g, z);
      const ch = (q, c, i, j, k, o = {}) => b.add(q, c, i, j, k, Object.assign({ m }, o));
      ch(box(0.62, 0.09, 0.78), C.wood, 0, 0.42, 0); ch(box(0.1, 1.65, 0.78), C.wood2, -0.31, 0.95, 0, { rz: 0.06 }); ch(cyl(0.39, 0.39, 0.1, 18), C.wood2, -0.355, 1.75, 0, { rz: Math.PI / 2 + 0.06 });
      for (const d of [-1, 1]) { ch(box(0.09, 0.5, 0.09), C.wood, 0.27, 0.2, d * 0.34); ch(box(0.09, 0.5, 0.09), C.wood, -0.27, 0.2, d * 0.34); ch(box(0.6, 0.08, 0.1), C.wood2, 0.02, 0.8, d * 0.4); ch(box(0.07, 0.4, 0.08), C.wood2, 0.27, 0.62, d * 0.4); }
      person(b, { x, y: g, z, ry: -Math.PI / 2 - 0.35, robe: C.green, hands: [[0.42, 0.84, 0.3], [0.46, 1.16, -0.3]], sit: true, sunHead: true, s: 1.12, skin: C.gold });
      const hand = V(0.5 * 1.12, 1.2 * 1.12, -0.3 * 1.12).applyMatrix4(m);
      b.add(tube([[0, -0.15, 0], [0.02, 0.15, 0], [0, 0.36, 0.02]], 0.016, 6), C.green2, hand.x, hand.y, hand.z);
      flower(b, hand.x, hand.y + 0.42, hand.z, 0.15, C.red);
      const ty = pile(b, x - 1.5, y + 0.15, z + 1.2, 6, 14, 1.15); b.add(ball(0.2, 16), C.stone3, x - 1.5, ty + 0.19, z + 1.2);
      pile(b, x + 1.55, y + 0.2, z + 1.05, 4, 23, 1.05);
      milestone(b, SX(4) - 1.4, roadZ(SX(4) - 1.4) - 1.6, 4);
      cypress(b, x - 2.9, z - 1.5, 1.35); cypress(b, x + 2.9, z - 1.5, 1.25);
      b.mesh();
    })();
    function flower(b, x, y, z, r, c, m) {
      for (const [n, rr, up] of [[10, 0.95, 0], [7, 0.6, 0.3], [4, 0.25, 0.5]]) for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + rr; b.add(ball(r * 0.36, 7), n === 7 && c === C.red ? '#d2453b' : n === 4 && c !== C.red ? C.wood2 : c, x + Math.cos(a) * r * rr, y + up * r, z + Math.sin(a) * r * rr, { m, s: [1.15, 0.6, 1.15] });
      }
    }

    (function events() {                                   // V: the round table
      const b = new Block(), [x, y, z] = place(5, 2.2, -4.0);
      b.add(cyl(1.5, 1.5, 0.12, 36), C.wood2, x, y + 0.92, z); b.add(lathe([[1.42, 0], [1.54, 0.05], [1.42, 0.1]], 36), C.wood, x, y + 0.86, z);
      b.add(lathe([[0.62, 0], [0.55, 0.1], [0.24, 0.2], [0.36, 0.45], [0.2, 0.7], [0.5, 0.9]], 20), C.wood, x, y, z);
      const sit = [[-1.95, 0.1, C.red, 'cap', C.red2, C.cream, 1.3, C.skin2], [-0.75, -1.75, C.blue, 'veil', C.cream, null, 1, C.skin2], [0.95, -1.7, C.green, 0, C.hair, C.hair, 1, C.skin], [2.0, 0.05, C.red2, 0, '#5a3a20', null, 1, C.skin3]];
      sit.forEach(([dx, dz, robe, hood, cap, beard, long, skin], k) => {
        const ry = Math.atan2(dz, -dx);
        person(b, { x: x + dx, y, z: z + dz, ry, robe, hood, cap, beard, long, skin, bun: k === 3, hands: [[0.62, 1.03 + (k === 2 ? 0.3 : 0), 0.24], [0.62, 1.03, -0.22]], s: 1.08, belt: k === 1 ? C.red2 : C.brass });
      });
      const ty = y + 0.98;
      flask(b, x - 0.15, ty, z + 0.1, 1.15, C.red); flask(b, x + 0.42, ty, z - 0.35, 0.9, C.blue); flask(b, x - 0.55, ty, z - 0.45, 0.8, C.gold);
      for (let k = 0; k < 3; k++) { const kx = x - 0.75 + k * 0.22, kz = z + 0.72 + k * 0.1; b.add(box(0.34, 0.03, 0.035), C.iron, kx, ty + 0.02, kz, { ry: 0.5 }); b.add(new T.TorusGeometry(0.06, 0.018, 6, 12), C.iron, kx - 0.19, ty + 0.02, kz + 0.1, { rx: Math.PI / 2 }); }
      b.add(tube([[-0.28, 0, 0], [0.28, 0, 0]], 0.06, 10), C.paper, x + 0.72, ty + 0.06, z + 0.62, { ry: 0.4 });
      milestone(b, SX(5) - 1.4, roadZ(SX(5) - 1.4) - 1.6, 5);
      tree(b, x + 4.2, z - 2.2, 1.4, [C.leaf2, C.leaf, '#6d8a3e'], 83);
      b.mesh();
      // a small sun hangs over the table, as in the Events woodcut
      const s = new Block(); s.add(ball(0.26, 18), C.gold); for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU; s.add(new T.ConeGeometry(0.075, k % 2 ? 0.26 : 0.46, 4), k % 2 ? C.flame : C.gold, Math.cos(a) * (k % 2 ? 0.4 : 0.5), Math.sin(a) * (k % 2 ? 0.4 : 0.5), 0, { rz: a - Math.PI / 2 }); }
      const sm = s.mesh(M.flat, scene, false); movers.push((t) => { sm.position.set(x, y + 3.15 + Math.sin(t * 0.9) * 0.08, z - 0.2); sm.rotation.z = t * 0.12; });
    })();

    (function work() {                                     // VI: the anvil
      const b = new Block(), [x, y, z] = place(6, 1.9, -3.1);
      b.add(tube([[0, -0.1, 0], [0, 0.3, 0], [0, 0.72, 0]], [0.78, 0.68, 0.7], 24), C.bark, x, y, z); b.add(cyl(0.7, 0.7, 0.04, 24), C.wood2, x, y + 0.72, z);
      for (const r of [0.2, 0.38, 0.55]) b.add(new T.TorusGeometry(r, 0.012, 5, 26), C.bark, x, y + 0.745, z, { rx: Math.PI / 2 });
      b.add(box(0.85, 0.16, 0.56), C.iron, x, y + 0.82, z); b.add(box(0.46, 0.34, 0.36), C.iron, x, y + 1.05, z); b.add(box(1.0, 0.3, 0.48), C.iron2, x, y + 1.34, z);
      b.add(new T.ConeGeometry(0.2, 0.75, 14), C.iron2, x + 0.86, y + 1.38, z, { rz: -Math.PI / 2, s: [0.75, 1, 1] }); b.add(box(0.34, 0.12, 0.4), C.iron2, x - 0.62, y + 1.42, z);
      // rack of tools
      const X = x + 0.3, Z = z - 2.0, Y = land(X, Z);
      for (const d of [-1, 1]) b.add(cyl(0.07, 0.09, 2.7, 8), C.wood, X + d * 1.75, Y + 1.3, Z); b.add(cyl(0.06, 0.06, 3.9, 8), C.wood2, X, Y + 2.55, Z, { rz: Math.PI / 2 });
      for (let k = 0; k < 6; k++) {
        const q = X - 1.35 + k * 0.54, L = 0.6 + (k % 3) * 0.16; b.add(cyl(0.025, 0.025, L, 6), k % 2 ? C.wood : C.iron, q, Y + 2.45 - L / 2, Z + 0.08);
        if (k % 3 === 0) b.add(box(0.3, 0.14, 0.14), C.iron, q, Y + 2.4 - L, Z + 0.08);
        else if (k % 3 === 1) for (const d of [-1, 1]) b.add(tube(curve([[0, 0, 0], [d * 0.09, -0.12, 0], [d * 0.02, -0.28, 0]], 6), 0.02, 6), C.iron, q, Y + 2.45 - L, Z + 0.08);
        else b.add(lathe([[0.15, 0], [0.13, 0.06], [0.08, 0.22], [0, 0.2]], 14), C.brass, q, Y + 2.2 - L, Z + 0.08);
      }
      // the hearth
      const hx = x - 1.7, hz = z - 0.6, hy = land(hx, hz); bricks(b, hx, hy - 0.08, hz, 0.62, 0.68, 0.6, 3, 12, [C.brick, C.brick2, C.brick3]);
      for (let k = 0; k < 9; k++) b.add(ball(0.13, 6), k % 2 ? C.ink : C.red2, hx + Math.cos(k * 2.4) * 0.34, hy + 0.55, hz + Math.sin(k * 2.4) * 0.34);
      b.add(cyl(0.34, 0.3, 0.55, 14), C.wood, x + 1.75, y + 0.26, z + 0.35); b.add(cyl(0.29, 0.29, 0.02, 14), '#5f93b8', x + 1.75, y + 0.5, z + 0.35);
      person(b, { x: x + 0.62, y, z: z - 0.95, ry: -Math.PI / 2 - 0.3, robe: C.blue, hood: 'cap', cap: C.red2, beard: C.cream, skin: C.skin2, hands: [[0.45, 1.2, 0.3], [0.42, 1.42, -0.3]], s: 1.36 });
      milestone(b, SX(6) - 1.4, roadZ(SX(6) - 1.4) - 1.6, 6);
      tree(b, x + 4.4, z - 2.4, 1.3, [C.leaf, C.leaf2], 91);
      b.mesh();
      fire(hx, hy + 0.56, hz, 0.95);
      const h = new Block(); h.add(cyl(0.028, 0.034, 0.75, 8), C.wood2, 0.36, 0, 0, { rz: Math.PI / 2 }); h.add(box(0.17, 0.34, 0.17), C.iron, 0.74, 0, 0);
      const hm = h.mesh(); hm.position.set(x + 0.2, y + 1.78, z - 0.5); hm.rotation.order = 'YXZ';
      const sp = new Block().add(ball(0.03, 5), C.flame3).geometry(), sparks = [...Array(7)].map((_, k) => { const m = new T.Mesh(sp, M.flat); scene.add(m); return { m, a: k * 0.9 }; });
      movers.push((t) => {
        const f = (t * 0.62) % 1, up = f < 0.62 ? smooth(0, 0.62, f) : 1 - Math.pow((f - 0.62) / 0.12, 2);
        hm.rotation.set(0, -Math.PI / 2 + 0.25, f < 0.74 ? mix(-0.16, 1.1, clamp(up, 0, 1)) : -0.16);
        const q = f > 0.74 ? (f - 0.74) / 0.26 : -1;
        for (const s of sparks) { s.m.visible = q >= 0; s.m.position.set(x + 0.1 + Math.cos(s.a) * q * 0.9, y + 1.55 + q * 0.9 - q * q * 1.4, z + 0.15 + Math.sin(s.a) * q * 0.5); }
      });
    })();

    (function toolbox() {                                  // VII: the red chest
      const b = new Block(), [x, y, z] = place(7, 2.0, -3.2), W = 2.3, D = 1.35, H = 1.05;
      for (const d of [-1, 1]) { b.add(box(W, H, 0.12), C.red, x, y + H / 2 + 0.1, z + d * (D / 2)); b.add(box(0.12, H, D), C.red, x + d * (W / 2), y + H / 2 + 0.1, z); }
      b.add(box(W, 0.1, D), C.red2, x, y + 0.16, z); b.add(box(W + 0.24, 0.16, D + 0.24), C.wood, x, y + 0.08, z);
      b.add(box(W * 0.94, 0.04, D * 0.94), C.ink, x, y + 0.62, z); b.add(box(0.07, 0.5, D), C.wood2, x - 0.25, y + 0.85, z); b.add(box(W, 0.5, 0.07), C.wood2, x, y + 0.85, z - 0.1);
      for (const i of [-1, 1]) for (const d of [-1, 1]) b.add(box(0.2, H + 0.04, 0.2), C.brass, x + i * (W / 2), y + H / 2 + 0.1, z + d * (D / 2));
      b.add(box(0.36, 0.42, 0.06), C.brass, x, y + 0.85, z + D / 2 + 0.07); b.add(cyl(0.05, 0.05, 0.05, 10), C.ink, x, y + 0.85, z + D / 2 + 0.1, { rx: Math.PI / 2 });
      const lid = new T.Matrix4().makeRotationX(-0.35).setPosition(x, y + H + 0.1, z - D / 2);
      b.add(box(W, D * 0.95, 0.1), '#e08a3a', 0, D / 2, 0.0, { m: lid }); b.add(box(W, 0.1, 0.34), C.red, 0, D * 0.95, 0.12, { m: lid });
      for (const d of [-1, 1]) b.add(box(0.1, D * 0.95, 0.34), C.red, d * W / 2, D / 2, 0.12, { m: lid });
      b.add(box(W + 0.02, D * 0.97, 0.08), C.red2, 0, D / 2, -0.08, { m: lid });
      pot(b, x - 0.75, y + 0.66, z + 0.25, 1.6, C.copper2); pot(b, x - 0.75, y + 0.72, z - 0.4, 1.3, C.brass); pot(b, x + 0.75, y + 0.66, z + 0.28, 1.45, C.brass); flask(b, x + 0.85, y + 0.75, z - 0.4, 1.2, C.blue); flask(b, x + 0.2, y + 0.75, z - 0.42, 1.05, C.red);
      b.add(tube([[0, 0, 0], [0.28, 0.95, 0.1]], [0.05, 0.075], 8), C.wood2, x - 0.75, y + 0.95, z + 0.25); b.add(tube([[0, 0, 0], [-0.2, 1.1, -0.05]], [0.03, 0.04], 7), C.iron, x + 0.75, y + 0.9, z + 0.28); b.add(box(0.36, 0.16, 0.16), C.iron, x + 0.54, y + 2.0, z + 0.23, { rz: 0.2 });
      // a lantern on a pole, since it is night by now
      const lx = x - 2.2, lz = z - 0.2, ly = land(lx, lz); b.add(tube(curve([[0, -0.1, 0], [0, 2.5, 0], [0.18, 2.9, 0], [0.6, 2.85, 0]], 20), 0.05, 8), C.wood, lx, ly, lz);
      b.add(cyl(0.2, 0.16, 0.06, 8), C.iron, lx + 0.6, ly + 2.1, lz); b.add(new T.ConeGeometry(0.24, 0.2, 8), C.iron, lx + 0.6, ly + 2.66, lz); for (let k = 0; k < 4; k++) b.add(cyl(0.014, 0.014, 0.45, 5), C.iron, lx + 0.6 + Math.cos(k * 1.57 + 0.78) * 0.17, ly + 2.34, lz + Math.sin(k * 1.57 + 0.78) * 0.17);
      pile(b, x + 2.0, y, z + 0.3, 3, 33, 1.1);
      milestone(b, SX(7) - 1.4, roadZ(SX(7) - 1.4) - 1.6, 7);
      cypress(b, x + 3.6, z - 1.7, 1.35); tree(b, x - 4.4, z - 2.6, 1.25, [C.leaf2, C.leaf], 101);
      b.mesh();
      fire(lx + 0.6, ly + 2.15, lz, 0.42, 1.3);
    })();

    (function library() {                                  // VIII: the scholar at the lectern
      const b = new Block(), [x, y, z] = place(8, 2.2, -3.6);
      const lx = x - 0.9;
      b.add(box(0.95, 0.14, 0.8), C.wood, lx, y + 0.05, z); b.add(lathe([[0.32, 0], [0.24, 0.12], [0.16, 0.3], [0.22, 0.6], [0.16, 0.85], [0.3, 1.02]], 16), C.wood2, lx, y + 0.1, z);
      b.add(box(1.0, 0.08, 0.85), C.wood, lx, y + 1.2, z, { rz: 0.42 }); book(b, lx - 0.03, y + 1.27, z, 0.78, { rz: 0.42, ry: 0 });
      person(b, { x: x + 0.15, y, z, ry: Math.PI, robe: C.blue, hood: 'veil', cap: C.cream, beard: C.hair, skin: C.skin2, look: -0.5, hands: [[0.55, 1.22, 0.26], [0.6, 1.24, -0.24]], s: 1.12 });
      // the shelves
      const sx = x + 1.6, sz = z - 1.4, sy = land(sx, sz) - 0.05, R = rng(77), tones = [C.red, C.red2, C.blue, C.blue2, C.green, C.green2, C.wood2, C.brass, C.cream];
      b.add(box(3.4, 3.0, 0.1), C.bark, sx, sy + 1.5, sz - 0.28); for (const d of [-1, 1]) b.add(box(0.12, 3.05, 0.62), C.wood, sx + d * 1.7, sy + 1.5, sz);
      for (let r = 0; r < 5; r++) {
        b.add(box(3.4, 0.08, 0.62), C.wood, sx, sy + 0.12 + r * 0.72, sz); if (r === 4) break;
        for (let q = -1.6; q < 1.5;) { const w = 0.08 + R() * 0.09, h = 0.42 + R() * 0.18; if (R() > 0.07) b.add(box(w * 0.94, h, 0.42), tones[Math.floor(R() * 9)], sx + q + w / 2, sy + 0.17 + r * 0.72 + h / 2, sz + 0.05, { rz: R() > 0.9 ? 0.14 : 0 }); q += w; }
      }
      b.add(box(3.7, 0.14, 0.75), C.wood2, sx, sy + 3.1, sz);
      pile(b, x + 1.15, y, z + 0.75, 6, 44, 1.1); pile(b, x + 1.9, y, z + 0.5, 4, 51, 1.1); 
      const cy = pile(b, lx - 1.15, y, z + 0.15, 4, 57, 1.05); b.add(cyl(0.05, 0.06, 0.34, 10), C.cream, lx - 1.15, cy + 0.17, z + 0.15); b.add(lathe([[0.16, 0], [0.17, 0.03], [0.05, 0.05]], 14), C.brass, lx - 1.15, cy, z + 0.15);
      milestone(b, SX(8) - 1.4, roadZ(SX(8) - 1.4) - 1.6, 8);
      cypress(b, x - 3.6, z - 1.6, 1.3);
      b.mesh();
      fire(lx - 1.15, cy + 0.32, z + 0.15, 0.26, 1.2);
    })();

    (function contact() {                                  // IX: the dove, the letter and the city
      const b = new Block(), [x, y, z] = place(9, 2.1, -3.3);
      for (let k = 0; k < 3; k++) b.add(cyl(1.35 - k * 0.32, 1.45 - k * 0.32, 0.2, 28), k % 2 ? C.stone3 : C.stone, x, y + 0.08 + k * 0.2, z);
      b.add(lathe([[0.34, 0], [0.26, 0.1], [0.22, 0.3], [0.2, 1.0], [0.26, 1.1], [0.42, 1.2]], 22), C.stone3, x, y + 0.56, z);
      b.add(lathe([[0, 0], [0.26, 0], [0.3, 0.06], [0.5, 0.32], [0.46, 0.6], [0.2, 0.84], [0.14, 1.0], [0.24, 1.06], [0.1, 1.16], [0.07, 1.26], [0, 1.32]], 28), C.brass, x, y + 1.76, z);
      for (const d of [-1, 1]) {
        const s = curve([[0.42, 0.02, 0], [0.95, 0.1, 0.1], [0.9, 0.5, 0], [0.6, 0.72, -0.1], [0.82, 1.1, 0], [0.62, 1.42, 0.1], [0.4, 1.3, 0.16]], 34);
        b.add(tube(s.map((p) => V(p.x * d, p.y, p.z)), s.map((_, k) => 0.035 + 0.06 * Math.sin((k / 34) * Math.PI * 0.8 + 0.3)), 9), C.copper2, x, y + 0.62, z + 0.1);
        b.add(ball(0.085, 10), C.copper2, x + d * 0.36, y + 1.9, z + 0.28, { s: [1.3, 0.85, 0.9] });
      }
      milestone(b, SX(9) - 1.4, roadZ(SX(9) - 1.4) - 1.6, 9);
      tree(b, x + 4.3, z - 1.8, 1.3, [C.jac, C.jac2], 131); tree(b, x - 4.2, z - 2.4, 1.25, [C.leaf, C.leaf2], 137);
      castle(b, x + 9, z - 19, 1.9);
      b.mesh();
      const d = new T.Group(); scene.add(d); d.scale.setScalar(1.25);
      const k = new Block(); k.add(ball(0.24, 18), C.cream, 0, 0, 0, { s: [1.75, 0.85, 0.85] }); k.add(ball(0.14, 14), C.cream, -0.44, 0.13, 0); k.add(new T.ConeGeometry(0.04, 0.16, 6), C.gold, -0.62, 0.11, 0, { rz: Math.PI / 2 }); k.add(ball(0.018, 6), C.ink, -0.53, 0.17, 0.095);
      for (let q = -2; q <= 2; q++) k.add(ball(0.2, 8), C.paper, 0.56, -0.02, q * 0.07, { s: [1.3, 0.12, 0.3], ry: -q * 0.22 });
      k.add(box(0.44, 0.32, 0.025), C.paper, -0.72, -0.12, 0.02, { rz: 0.12 }); k.add(cyl(0.075, 0.075, 0.035, 14), C.red, -0.72, -0.12, 0.045, { rx: Math.PI / 2 });
      for (let q = 0; q < 2; q++) k.add(box(0.26, 0.014, 0.01), C.ink, -0.72, -0.01 - q * 0.2 - 0.0, 0.038, { rz: 0.12 });
      k.mesh(M.ink, d);
      const wings = [1, -1].map((s) => { const w = new Block(); for (let q = 0; q < 7; q++) w.add(ball(0.3, 10), q % 2 ? C.cream : C.stone3, 0.02 + q * 0.085 - 0.12, 0.01 * q, s * (0.3 + (6 - q) * 0.075), { s: [0.24, 0.07, 1.25 + (6 - q) * 0.13], ry: s * (0.2 - q * 0.17) }); return w.mesh(M.ink, d); });
      movers.push((t) => { const f = Math.sin(t * 5.2); wings[0].rotation.x = -0.45 - f * 0.55; wings[1].rotation.x = 0.45 + f * 0.55; d.position.set(x + 0.25 + Math.sin(t * 0.5) * 0.25, y + 4.0 - f * 0.05 + Math.sin(t * 0.8) * 0.12, z + 0.35); d.rotation.set(0, 0.35 + Math.sin(t * 0.4) * 0.15, -0.08); });
    })();

    /* ==== country between the scenes ========================================= */
    (function countryside() {
      const R = rng(1234), clear = (x, z) => Math.abs(x - riverX(z)) > 4.4;
      for (let part = 0; part < 6; part++) {               // split so that what is off screen is skipped
        const b = new Block(), x0 = -26 + part * ((END + 60) / 6), wd = (END + 60) / 6;
        for (let k = 0; k < 15; k++) {
          const x = x0 + R() * wd, z = roadZ(x) - 10 - R() * 24; if (!clear(x, z)) continue;
          if (R() > 0.5) tree(b, x, z, 0.8 + R() * 0.5, R() > 0.5 ? [C.leaf, C.leaf2] : [C.leaf2, '#6d8a3e'], Math.floor(R() * 500)); else cypress(b, x, z, 1 + R() * 0.7);
        }
        for (let k = 0; k < 16; k++) { const x = x0 + R() * wd, z = roadZ(x) + (R() > 0.45 ? 1.4 + R() * 2.2 : -1.3 - R()); if (clear(x, z)) b.add(lumpy(0.12 + R() * 0.15, 0.3, k, 1), k % 2 ? C.stone : C.stone2, x, land(x, z) + 0.03, z, { s: [1.3, 0.8, 1] }); }
        for (let k = 0; k < 16; k++) { const x = x0 + R() * wd, z = roadZ(x) + (R() > 0.4 ? 1.5 + R() * 2.3 : -1.4 - R()); if (!clear(x, z)) continue; const y = land(x, z), h = 0.28 + R() * 0.2; b.add(cyl(0.012, 0.014, h, 5), C.green2, x, y + h / 2, z); flower(b, 0, 0, 0, 0.1, [C.red, C.gold, C.cream, C.jac][k % 4], new T.Matrix4().makeRotationX(0.95).setPosition(x, y + h, z)); }
        b.mesh();
      }
      const far = new Block(); castle(far, SX(3) + 7, -33, 1.15); castle(far, SX(6) - 4, -36, 1.3); far.mesh(M.ink, scene, false);
      // grass, one tuft drawn many times
      const t = new Block();
      for (let k = 0; k < 5; k++) { const a = (k - 2) * 0.32; t.add(new T.ConeGeometry(0.02, 0.24 - Math.abs(k - 2) * 0.03, 3), k % 2 ? '#3d5526' : '#4c6a2c', Math.sin(a) * 0.09, 0.1, (k % 2) * 0.04, { rz: -a }); }
      const n = coarse ? 1100 : 2200, g = new T.InstancedMesh(t.geometry(), M.grass, n), q = new T.Object3D();
      for (let k = 0; k < n; k++) {
        let x, z; do { x = -24 + R() * (END + 48); z = roadZ(x) + (R() > 0.5 ? 1 : -1) * (1.05 + Math.pow(R(), 1.6) * 7); } while (!clear(x, z));
        q.position.set(x, land(x, z) - 0.02, z); q.rotation.y = R() * TAU; q.scale.setScalar(0.7 + R() * 0.9); q.updateMatrix(); g.setMatrixAt(k, q.matrix);
      }
      g.frustumCulled = false; g.receiveShadow = true; scene.add(g);
    })();

    /* ==== sky furniture: it follows the camera, so it stays far away ========= */
    const skyG = new T.Group(); scene.add(skyG);
    const sunB = new Block();
    for (let k = 0; k < 24; k++) {                         // wavy red and yellow rays, as on the tapestry
      const a = (k / 24) * TAU, long = k % 2 === 0, L = long ? 15 : 9.5, P = [], I = [], n = 14;
      for (let j = 0; j <= n; j++) { const t = j / n, w = (long ? 0.95 : 1.0) * (1 - t) * (1 - 0.15 * Math.sin(t * 9)), o = long ? Math.sin(t * 8) * 0.42 * t : 0, r = 5.0 + t * L; P.push(Math.cos(a) * r - Math.sin(a) * (o + w), Math.sin(a) * r + Math.cos(a) * (o + w), 0, Math.cos(a) * r - Math.sin(a) * (o - w), Math.sin(a) * r + Math.cos(a) * (o - w), 0); if (j < n) I.push(j * 2, j * 2 + 1, j * 2 + 2, j * 2 + 2, j * 2 + 1, j * 2 + 3); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); sunB.add(g, long ? C.flame : C.gold);
    }
    const rays = sunB.mesh(M.sky, skyG, false);
    const face = new Block(); face.add(new T.CircleGeometry(5.6, 40), C.flame, 0, 0, 0.2); face.add(new T.CircleGeometry(4.7, 40), C.gold, 0, 0, 0.5); face.add(new T.CircleGeometry(3.6, 40), '#f7cf5a', 0, 0, 0.8);
    const disc = face.mesh(M.sky, skyG, false);
    const moonB = new Block(); moonB.add(new T.CircleGeometry(4.2, 40), C.cream, 0, 0, 0); [[-1.2, 1, 0.8], [1.3, -0.6, 1], [0.2, 2, 0.45], [-1, -1.7, 0.6]].forEach(([i, j, r]) => moonB.add(new T.CircleGeometry(r, 20), '#d9cba6', i, j, 0.3));
    const moon = moonB.mesh(M.sky, skyG, false);
    const clouds = [...Array(6)].map((_, k) => {
      const b = new Block(), R = rng(k * 71 + 5); for (let j = 0; j < 7; j++) b.add(ball(2.0 + R() * 1.4, 14), C.paper, (j - 3) * 2.2, R() * 1.4 - Math.abs(j - 3) * 0.35, (R() - 0.5) * 2, { s: [1.25, 0.72, 0.6] });
      const m = b.mesh(M.ink, skyG, false); m.userData = { x: -70 + k * 27, y: 17 + (k % 3) * 5, s: 0.7 + (k % 2) * 0.35 }; return m;
    });
    const starB = new Block(); (function () { const R = rng(44); for (let k = 0; k < 46; k++) { const s = new T.Shape(), r = 0.35 + R() * 0.4; for (let j = 0; j < 10; j++) { const a = (j / 10) * TAU + Math.PI / 2, q = j % 2 ? r * 0.42 : r; j ? s.lineTo(Math.cos(a) * q, Math.sin(a) * q) : s.moveTo(Math.cos(a) * q, Math.sin(a) * q); } starB.add(new T.ShapeGeometry(s), C.gold, -75 + R() * 150, 9 + R() * 28, 0, { rz: R() }); } })();
    const stars = starB.mesh(M.sky, skyG, false);
    [rays, disc, moon, stars, ...clouds].forEach((m) => { m.frustumCulled = false; });

    /* The day turns as the road goes on: dawn, blue noon, amber, night, then a red sunrise. */
    const DAY = [ //  stop, sky top, sky low, light, sun (x, y, scale), night
      [0, '#e6cf98', '#f8edd0', '#ffffff', -27, 23, 1, 0], [1.5, '#c9d6c4', '#f6ecd0', '#ffffff', -22, 25, 0.9, 0], [3, '#5d93c0', '#e2ead8', '#ffffff', -20, 27, 0.8, 0],
      [4.4, '#6c9cc2', '#efe7c6', '#ffffff', -12, 26, 0.8, 0], [5.5, '#d99a4e', '#f8e0a0', '#fff0d2', -22, 19, 1.05, 0], [6.2, '#7c4a55', '#eda55a', '#f1cfae', -24, 9, 1.15, 0.3],
      [7, '#15233f', '#3f5f88', '#8b9cc6', -24, -22, 1, 1], [8, '#101c36', '#35527c', '#8496c4', -24, -22, 1, 1], [8.6, '#54375a', '#d9794a', '#c9a9a6', -18, -4, 1.2, 0.45], [9, '#c2492f', '#f8cf79', '#fff0dc', -13, 13, 1.35, 0],
    ].map((k) => [k[0], new T.Color(k[1]), new T.Color(k[2]), new T.Color(k[3]), k[4], k[5], k[6], k[7]]);
    const day = { top: new T.Color(), low: new T.Color(), night: 0 };
    function setDay(s) {
      let k = 0; while (k < DAY.length - 2 && s > DAY[k + 1][0]) k++;
      const a = DAY[k], b = DAY[k + 1], t = clamp((s - a[0]) / (b[0] - a[0]), 0, 1);
      day.top.lerpColors(a[1], b[1], t); day.low.lerpColors(a[2], b[2], t); U.uTint.value.lerpColors(a[3], b[3], t); U.uFog.value.copy(day.low);
      const x = mix(a[4], b[4], t), y = mix(a[5], b[5], t), sc = mix(a[6], b[6], t); day.night = mix(a[7], b[7], t);
      rays.position.set(x, y, -150); disc.position.set(x, y, -149); rays.scale.setScalar(sc); disc.scale.setScalar(sc);
      moon.position.set(-14, mix(-14, 25, smooth(0.35, 1, day.night)), -148); moon.visible = day.night > 0.35;
      stars.visible = day.night > 0.3; stars.position.set(0, 0, -152);
    }

    /* ==== the walker ========================================================= */
    const walker = (function () {
      const SIZE = 1.28, root = new T.Group(); scene.add(root); root.scale.setScalar(SIZE);   // larger than the townsfolk, as on the tapestry
      const LIMB = 10;
      const HIP = 0.93, THIGH = 0.45, SHIN = 0.43, ARM = 0.3, FORE = 0.29;
      /* a limb: n rings with a radius and a colour each */
      function limb(rings) {
        const n = rings.length, g = new T.BufferGeometry(), pos = new Float32Array(n * (LIMB + 1) * 3), nor = new Float32Array(pos.length), col = [], h = [];
        rings.forEach((r) => { tmpC.set(r[2]); for (let j = 0; j <= LIMB; j++) { col.push(tmpC.r, tmpC.g, tmpC.b); h.push(r[0] * 0.62 + (j / LIMB) * 0.0 + 0.05 * Math.sin((j / LIMB) * TAU)); } });
        g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setAttribute('hc', new T.Float32BufferAttribute(h, 1));
        g.setIndex(tubeIndex(n, LIMB)); const m = new T.Mesh(g, F.two); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; root.add(m);
        const pts = rings.map(() => V(0, 0, 0)), rad = rings.map((r) => r[1]);
        /* bend it from a to c through joint b, rounding the corner; r[0] runs 0..1..2 */
        return (a, b, c, ref) => {
          rings.forEach((r, k) => {
            const u = r[0], R = 0.3;
            if (u < 1 - R) pts[k].lerpVectors(a, b, u); else if (u > 1 + R) pts[k].lerpVectors(b, c, u - 1);
            else { const t = (u - 1 + R) / (2 * R), p = V(0, 0, 0).lerpVectors(a, b, 1 - R), q = V(0, 0, 0).lerpVectors(b, c, R); pts[k].copy(p).multiplyScalar((1 - t) * (1 - t)).addScaledVector(b, 2 * t * (1 - t)).addScaledVector(q, t * t); }
          });
          fillTube(pos, nor, pts, rad, LIMB, ref); g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
        };
      }
      const leg = () => limb([[0, 0.07, C.trouser], [0.05, 0.105, C.trouser], [0.12, 0.124, C.trouser], [0.25, 0.128, C.trouser], [0.55, 0.112, C.trouser], [0.8, 0.098, C.trouser], [1, 0.094, C.trouser], [1.18, 0.1, C.trouser], [1.32, 0.105, C.trouser], [1.36, 0.1, C.trouser], [1.37, 0.108, C.boot], [1.42, 0.112, C.boot], [1.44, 0.092, C.boot], [1.62, 0.086, C.boot], [1.85, 0.07, C.boot], [2.02, 0.072, C.boot]]);
      const sleeve = () => limb([[-0.02, 0.05, C.red], [0.06, 0.08, C.red], [0.2, 0.087, C.red], [0.5, 0.083, C.red], [0.8, 0.08, C.red], [1, 0.082, C.red], [1.25, 0.08, C.red], [1.55, 0.074, C.red], [1.74, 0.07, C.red], [1.75, 0.078, C.red2], [1.88, 0.078, C.red2], [1.89, 0.045, C.skin], [2.02, 0.036, C.skin]]);
      const legs = [leg(), leg()], arms = [sleeve(), sleeve()];

      /* boots */
      const boots = [0, 1].map(() => {
        const b = new Block(); b.add(ball(0.09, 14), C.boot, 0.055, -0.025, 0, { s: [1.75, 0.72, 0.86] }); b.add(ball(0.078, 12), C.boot, -0.005, 0.005, 0); b.add(box(0.27, 0.035, 0.135), C.ink, 0.05, -0.075, 0);
        return b.mesh(F.ink, root);
      });
      /* hands: a palm with curled fingers */
      const hands = [0, 1].map((k) => {
        const b = new Block(); b.add(ball(0.05, 12), C.skin, 0, -0.045, 0, { s: [0.95, 1.2, 0.62] });
        for (let j = 0; j < 4; j++) { const x = -0.034 + j * 0.022; b.add(tube(curve([[x, -0.085, 0], [x + 0.004, -0.125, (k ? 1 : -1) * 0.012], [x + 0.004, -0.13, (k ? 1 : -1) * 0.045]], 6), 0.0125, 6), C.skin, 0, 0, 0); }
        b.add(tube(curve([[0.035, -0.03, 0], [0.068, -0.06, 0], [0.062, -0.09, (k ? 1 : -1) * 0.018]], 6), 0.0145, 6), C.skin); return b.mesh(F.ink, root);
      });

      /* body: the red shirt */
      const body = new T.Group(); root.add(body);
      const tb = new Block();
      const shirt = lathe([[0.158, 0.0], [0.17, 0.05], [0.186, 0.16], [0.2, 0.28], [0.198, 0.38], [0.165, 0.465], [0.09, 0.515], [0.06, 0.53]], 40);
      { const P = shirt.attributes.position; for (let k = 0; k < P.count; k++) { const x = P.getX(k), y = P.getY(k), z = P.getZ(k), a = Math.atan2(z, x), w = 1 + 0.022 * Math.cos(a * 11 + y * 9) * (1 - y); P.setXYZ(k, x * w * 0.76, y, z * w * 1.02); } shirt.computeVertexNormals(); }
      tb.add(shirt, C.red); for (const d of [-1, 1]) tb.add(ball(0.088, 14), C.red, 0, 0.428, d * 0.158, { s: [0.95, 0.9, 1] });
      tb.add(lathe([[0.166, 0], [0.18, 0.025], [0.166, 0.05]], 30), C.boot, 0, -0.012, 0, { s: [0.8, 1, 1.03] }); tb.add(box(0.03, 0.07, 0.085), C.brass, 0.142, 0.014, 0); tb.add(box(0.034, 0.035, 0.05), C.boot, 0.144, 0.014, 0);
      // placket, buttons, collar and the tied lace
      tb.add(tube(curve([[0.13, 0.05, 0], [0.153, 0.2, 0], [0.152, 0.34, 0], [0.112, 0.46, 0]], 14), 0.021, 6), C.red2, 0, 0, 0); [0.1, 0.18, 0.26].forEach((y) => tb.add(ball(0.0135, 8), C.gold, 0.158 + (y > 0.15 ? 0.014 : 0.004), y, 0));
      for (const d of [-1, 1]) { tb.add(tube(curve([[0.105, 0.44, d * 0.012], [0.075, 0.515, d * 0.065], [-0.02, 0.555, d * 0.085], [-0.07, 0.55, 0]], 14), [...Array(15)].map((_, k) => 0.014 + 0.016 * Math.sin((k / 14) * Math.PI)), 7), C.red2); tb.add(tube(curve([[0.135, 0.42, 0], [0.155, 0.38, d * 0.035], [0.166, 0.3, d * 0.045]], 8), 0.0075, 5), C.brass); }
      tb.add(cyl(0.056, 0.066, 0.13, 12), C.skin, 0.004, 0.565, 0);
      tb.mesh(F.ink, body);

      /* the shirt tail: each ring goes round both thighs, wherever they are */
      const TS = 48, TR = 9, tg = new T.BufferGeometry(), tp = new Float32Array((TS + 1) * TR * 3), tcol = [], th = [];
      for (let r = 0; r < TR; r++) for (let j = 0; j <= TS; j++) { tmpC.set(r === TR - 1 ? C.red2 : C.red); tcol.push(tmpC.r, tmpC.g, tmpC.b); th.push(r * 0.03 + 0.12 * (j / TS)); }
      tg.setAttribute('position', new T.BufferAttribute(tp, 3)); tg.setAttribute('color', new T.Float32BufferAttribute(tcol, 3)); tg.setAttribute('hc', new T.Float32BufferAttribute(th, 1));
      { const I = []; for (let r = 0; r < TR - 1; r++) for (let j = 0; j < TS; j++) { const a = r * (TS + 1) + j, b = a + TS + 1; I.push(a, a + 1, b, b, a + 1, b + 1); } tg.setIndex(I); tg.computeVertexNormals(); }
      const tail = new T.Mesh(tg, F.two); tail.castShadow = tail.receiveShadow = true; tail.frustumCulled = false; root.add(tail);
      const TB = 12, beads = [...Array(TB * 2)].map(() => V(0, 0, 0)), out = new Float32Array(TS + 1);
      function drapeTail(hips, knees, ankles, hipY, sway) {
        // each leg as a string of beads, hip to knee and a little of the shin
        for (let k = 0; k < 2; k++) for (let n = 0; n < TB; n++) { const u = n / 8; if (u <= 1) beads[k * TB + n].lerpVectors(hips[k], knees[k], u); else beads[k * TB + n].lerpVectors(knees[k], ankles[k], u - 1); }
        out.fill(0);
        for (let r = 0, o = 0; r < TR; r++) {
          const t = r / (TR - 1), y = 0.03 - 0.245 * t, room = mix(0.62, 1, smooth(0, 0.13, t));
          for (let j = 0; j <= TS; j++, o += 3) {
            const a = (j / TS) * TAU, c = Math.cos(a), s = Math.sin(a), fold = Math.cos(a * 9);
            let w = Math.max(out[j] * 0.985, Math.hypot(c * (0.134 + 0.045 * t), s * (0.172 + 0.07 * t)));   // cloth hangs straight down from wherever a thigh holds it out
            for (const q of beads) { const d = hipY + y - q.y, l = 0.0212 - d * d; if (l > 0) w = Math.max(w, q.x * c + q.z * s + Math.sqrt(l) * room); }
            out[j] = w; w += 0.012 * t * (1 + fold); tp[o] = c * w + sway * t; tp[o + 1] = hipY + y + 0.014 * fold * t; tp[o + 2] = s * w;
          }
        }
        tg.attributes.position.needsUpdate = true; tg.computeVertexNormals();
        const N = tg.attributes.normal; for (let r = 0; r < TR; r++) { const a = r * (TS + 1), b = a + TS, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b); N.setXYZ(a, x / 2, y / 2, z / 2); N.setXYZ(b, x / 2, y / 2, z / 2); }
      }

      /* head */
      const head = new T.Group(); body.add(head); head.position.set(0.012, 0.745, 0); head.scale.setScalar(1.16);
      const hb = new Block(), skull = new T.SphereGeometry(0.128, 40, 30);
      { const P = skull.attributes.position; for (let k = 0; k < P.count; k++) { let x = P.getX(k), y = P.getY(k), z = P.getZ(k); const low = clamp(-y / 0.128, 0, 1); z *= 0.86 - 0.16 * low; y *= 1.22; if (x > 0) x *= 1 + 0.05 * low; else x *= 1.02;
          const beard = x > -0.03 && y < -0.045 + 0.35 * Math.max(0, 0.05 - x) && !(Math.abs(z) < 0.03 && y > -0.075 && x > 0.09); if (beard) { const w = 1.075 + 0.03 * noise(z * 90, y * 90); x *= w; z *= w; y *= 1.05; } P.setXYZ(k, x, y, z); } skull.computeVertexNormals(); }
      hb.add(skull, (p) => { const beard = p.x > -0.033 && p.y < -0.047 + 0.35 * Math.max(0, 0.05 - p.x) && !(Math.abs(p.z) < 0.03 && p.y > -0.079 && p.x > 0.09); return beard ? C.hair : C.skin; });
      hb.add(tube(curve([[0.112, 0.038, 0], [0.142, 0.002, 0], [0.152, -0.018, 0], [0.128, -0.032, 0]], 10), [0.011, 0.013, 0.014, 0.016, 0.017, 0.019, 0.021, 0.022, 0.02, 0.016, 0.01], 9), C.skin); for (const d of [-1, 1]) hb.add(ball(0.013, 8), C.skin, 0.132, -0.024, d * 0.016);
      for (const d of [-1, 1]) {
        hb.add(ball(0.022, 12), C.cream, 0.105, 0.016, d * 0.045, { s: [0.7, 0.72, 1.15] }); hb.add(ball(0.0118, 8), C.ink, 0.118, 0.016, d * 0.043);
        hb.add(tube(curve([[0.127, 0.046, d * 0.014], [0.126, 0.056, d * 0.042], [0.103, 0.05, d * 0.072]], 8), [0.005, 0.008, 0.0095, 0.01, 0.0095, 0.009, 0.007, 0.005, 0.002], 6), C.hair);
        hb.add(tube(curve([[0.123, 0.031, d * 0.018], [0.124, 0.035, d * 0.042], [0.104, 0.026, d * 0.068]], 8), 0.0055, 5), C.skin3);
        hb.add(tube(curve([[0.141, -0.046, 0], [0.136, -0.052, d * 0.024], [0.118, -0.075, d * 0.046]], 8), [0.007, 0.01, 0.0115, 0.012, 0.0115, 0.011, 0.01, 0.007, 0.003], 6), C.hair);
        hb.add(ball(0.027, 10), C.skin, -0.004, 0.0, d * 0.112, { s: [0.8, 1.25, 0.5] });
      }
      hb.add(ball(0.02, 10), '#7d3f33', 0.127, -0.07, 0, { s: [0.7, 0.5, 1.3] });
      { const R = rng(31); for (let k = 0; k < 120; k++) { const a = 0.95 + R() * (TAU - 1.9), y = 0.075 - R() * 0.155, r = 0.122 - Math.max(0, -y) * 0.16 + R() * 0.024, front = Math.cos(a); if (front > 0.25 && y < 0.02) continue; hb.add(ball(0.025 + R() * 0.013, 7), k % 5 ? C.hair : '#2c211b', Math.cos(a) * r * 1.02, y, Math.sin(a) * r * 0.98); } }
      hb.mesh(F.face, head).receiveShadow = false;            // the brim would hide the face

      /* the camo hat, its flowers and leaf */
      const hat = new T.Group(); head.add(hat); hat.position.set(-0.01, 0.092, 0); hat.rotation.z = -0.07;
      const hh = new Block(), camo = (p) => { const n = noise(p.x * 15 + 3, p.z * 15 + p.y * 17) * 0.65 + noise(p.x * 31, p.z * 31 + p.y * 20 + 7) * 0.35; return n > 0.57 ? C.hat2 : n < 0.36 ? '#6f7440' : C.hat; };
      const crown = new T.LatheGeometry([[0.146, 0], [0.147, 0.03], [0.143, 0.07], [0.134, 0.115], [0.118, 0.138], [0.07, 0.148], [0, 0.146]].flatMap((p, k, A) => { if (k === A.length - 1) return [new T.Vector2(...p)]; const q = A[k + 1]; return [0, 0.34, 0.67].map((t) => new T.Vector2(mix(p[0], q[0], t), mix(p[1], q[1], t))); }), 90); crown.computeVertexNormals(); hh.add(crown, camo);
      const brim = new T.LatheGeometry([...Array(12)].map((_, k) => { const t = k / 11; return new T.Vector2(0.262 - t * 0.118, -0.034 * Math.pow(1 - t, 1.3) + 0.004); }).concat([...Array(8)].map((_, k) => { const t = k / 7; return new T.Vector2(0.144 + t * 0.118, 0.012 - 0.034 * Math.pow(t, 1.3) + 0.0); })), 96);
      { const P = brim.attributes.position; for (let k = 0; k < P.count; k++) { const x = P.getX(k), z = P.getZ(k), r = Math.hypot(x, z), a = Math.atan2(z, x); P.setY(k, P.getY(k) + ((r - 0.144) / 0.118) * (0.017 * Math.sin(a * 3 + 0.6) + 0.012 * Math.cos(a * 2))); } brim.computeVertexNormals(); }
      hh.add(brim, camo); hh.add(lathe([[0.146, 0.008], [0.154, 0.014], [0.152, 0.05], [0.144, 0.056]], 50), C.green2);
      hh.add(cyl(0.017, 0.017, 0.01, 14), C.brass, 0.1, 0.092, 0.096, { ry: 0.76, rx: Math.PI / 2 });
      const face = (x, y, z, rx, ry) => new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, 0, 'YXZ')).setPosition(x, y, z); flower(hh, 0, 0, 0, 0.056, C.red, face(0.035, 0.088, 0.14, 1.15, 0.2)); hh.add(tube(curve([[-0.03, 0.03, 0.15], [-0.055, 0.12, 0.15], [-0.085, 0.215, 0.13]], 8), 0.0055, 5), C.green2); flower(hh, 0, 0, 0, 0.036, C.red, face(-0.087, 0.222, 0.128, 0.7, -0.1));
      hh.add(new T.SphereGeometry(0.055, 14, 8), C.leaf, -0.07, 0.085, 0.165, { s: [1, 1, 0.16], ry: -0.5 }); hh.add(ball(0.03, 10), C.leaf2, 0.082, 0.07, 0.142, { s: [1.5, 0.5, 0.2], ry: 0.55, rz: 0.5 });
      flower(hh, 0, 0, 0, 0.05, C.red, face(-0.02, 0.088, -0.14, -1.15, 0)); hh.add(ball(0.045, 10), C.leaf, 0.045, 0.075, -0.15, { s: [1.3, 0.7, 0.2], ry: -0.4 });
      hh.mesh(M.two, hat);

      /* the forked branch staff: its foot is the origin */
      const staff = new T.Group(); root.add(staff);
      const sb = new Block(), sp = curve([[0, 0, 0], [0.018, 0.4, 0.01], [-0.014, 0.85, -0.012], [0.016, 1.3, 0.008], [-0.004, 1.72, 0]], 30);
      sb.add(tube(sp, sp.map((_, k) => 0.021 + 0.013 * (k / 30) + 0.004 * Math.sin(k * 1.9)), 9), C.wood);
      sb.add(tube(curve([[-0.004, 1.7, 0], [0.05, 1.84, 0.01], [0.075, 2.0, 0.0], [0.14, 2.12, 0.01]], 12), [...Array(13)].map((_, k) => 0.032 - k * 0.0021), 8), C.wood); sb.add(tube(curve([[-0.004, 1.7, 0], [-0.055, 1.86, 0], [-0.05, 2.03, 0], [-0.1, 2.17, 0]], 12), [...Array(13)].map((_, k) => 0.03 - k * 0.002), 8), C.wood); sb.add(tube(curve([[0.062, 1.92, 0], [0.02, 2.02, 0.01], [0.03, 2.1, 0.01]], 6), [0.019, 0.017, 0.015, 0.012, 0.01, 0.007, 0.004], 7), C.wood);
      sb.add(tube(curve([[0.014, 1.25, 0], [0.06, 1.33, 0.01], [0.075, 1.38, 0.01]], 5), [0.02, 0.016, 0.013, 0.01, 0.006, 0.002], 6), C.wood); sb.mesh(WHOLE.ink, staff);

      /* ---- the bones, hung on the same joints ---- */
      const BN = '#f3e7c6', BN2 = '#dfcda0', bones = [];
      const keep = (m) => { bones.push(m); m.visible = false; return m; };
      function long(L, r, pair) {                          // a long bone from the joint down -y
        const b = new Block(), shaft = (x, z, q) => b.add(tube([[x, 0, z], [x, -L * 0.1, z], [x * 1.3, -L * 0.5, z], [x, -L * 0.9, z], [x, -L, z]], [q * 1.5, q, q * 0.86, q, q * 1.45], 9), BN);
        if (pair) { shaft(r * 0.7, r * 0.5, r); shaft(-r * 0.9, -r * 0.7, r * 0.66); } else shaft(0, 0, r);
        for (const y of [0, -L]) for (const d of [-1, 1]) b.add(ball(r * 1.25, 10), BN, 0, y, d * r * 0.85);
        return keep(b.mesh(BONE, root));
      }
      const femur = [0, 1].map(() => long(THIGH, 0.044)), shin = [0, 1].map(() => long(SHIN, 0.035, true)), humerus = [0, 1].map(() => long(ARM, 0.035)), fore = [0, 1].map(() => long(FORE, 0.027, true));
      const footB = [0, 1].map(() => {
        const b = new Block(); b.add(ball(0.042, 10), BN, -0.035, -0.045, 0, { s: [1.3, 0.85, 0.9] }); b.add(ball(0.035, 9), BN2, 0.02, -0.02, 0, { s: [1.3, 0.8, 1.1] });
        for (let k = 0; k < 5; k++) { const z = (k - 2) * 0.027; b.add(tube([[0.03, -0.035, z * 0.6], [0.11, -0.058, z], [0.122, -0.06, z], [0.19 - Math.abs(k - 1) * 0.012, -0.078, z * 1.25]], [0.019, 0.015, 0.02, 0.013], 6), k % 2 ? BN : BN2); }
        return keep(b.mesh(BONE, root));
      });
      const handB = [0, 1].map((n) => {
        const b = new Block(), q = n ? 1 : -1; b.add(ball(0.026, 9), BN2, 0, -0.02, 0, { s: [1.2, 0.8, 0.7] });
        for (let j = 0; j < 4; j++) { const x = -0.03 + j * 0.02; b.add(tube([[x * 0.6, -0.025, 0], [x, -0.075, 0], [x * 1.05, -0.082, 0], [x * 1.1, -0.118, q * 0.012], [x * 1.1, -0.128, q * 0.045]], [0.011, 0.0105, 0.0135, 0.0115, 0.008], 6), BN); }
        b.add(tube([[0.018, -0.025, 0], [0.05, -0.052, 0], [0.056, -0.088, q * 0.016]], [0.012, 0.013, 0.008], 6), BN); return keep(b.mesh(BONE, root));
      });
      {
        const b = new Block();
        for (let k = 0; k < 13; k++) { const y = 0.03 + k * 0.047, x = -0.045 + 0.022 * Math.cos(k * 0.5); b.add(cyl(0.034, 0.037, 0.036, 9), k % 2 ? BN : BN2, x, y, 0); b.add(ball(0.013, 6), BN, x - 0.034, y - 0.008, 0, { s: [1.6, 0.8, 0.7] }); }
        for (let k = 0; k < 6; k++) {                       // ribs, back to breastbone
          const y = 0.435 - k * 0.05, w = 0.115 + 0.055 * Math.sin(((k + 1.2) / 6.6) * Math.PI), dp = 0.122 - Math.abs(k - 2.5) * 0.008, front = k < 5;
          for (const d of [-1, 1]) b.add(tube(curve([[-0.045, y + 0.022, d * 0.015], [-0.07, y + 0.022, d * w * 0.72], [0.0, y, d * w], [dp * 0.72, y - 0.026, d * w * 0.74], ...(front ? [[dp, y - 0.022, d * 0.022]] : [])], 14), 0.0145, 7), BN);
        }
        b.add(tube([[0.1, 0.44, 0], [0.122, 0.36, 0], [0.118, 0.25, 0]], [0.026, 0.022, 0.013], 7), BN, 0, 0, 0);
        for (const d of [-1, 1]) {
          b.add(tube(curve([[0.095, 0.452, d * 0.018], [0.075, 0.472, d * 0.08], [0.01, 0.462, d * 0.165]], 8), 0.017, 6), BN); b.add(ball(0.06, 10), BN2, -0.078, 0.38, d * 0.095, { s: [0.22, 1.2, 0.85] });
          b.add(ball(0.082, 12), BN, -0.012, 0.022, d * 0.07, { s: [0.7, 0.85, 0.72] }); b.add(ball(0.03, 9), BN2, -0.005, -0.012, d * 0.098);
        }
        b.add(ball(0.05, 10), BN2, -0.045, 0.0, 0, { s: [0.7, 1.2, 0.9] }); keep(b.mesh(BONE, body));
        const c = new Block();                              // the skull
        c.add(ball(0.122, 26), BN, -0.012, 0.028, 0, { s: [1.06, 1.0, 0.88] }); c.add(ball(0.07, 16), BN, 0.066, -0.03, 0, { s: [0.95, 0.9, 1.05] });
        for (const d of [-1, 1]) {
          c.add(ball(0.031, 14), C.ink, 0.102, 0.008, d * 0.045, { s: [0.75, 1.05, 1] }); c.add(new T.TorusGeometry(0.031, 0.0075, 7, 18), BN, 0.112, 0.008, d * 0.046, { ry: Math.PI / 2 - d * 0.42 });
          c.add(tube(curve([[0.1, -0.034, d * 0.055], [0.055, -0.036, d * 0.098], [-0.01, -0.022, d * 0.1]], 8), 0.0105, 6), BN);
        }
        c.add(new T.ConeGeometry(0.016, 0.036, 3), C.ink, 0.13, -0.034, 0, { s: [0.7, 1, 1] }); c.add(tube(curve([[0.092, -0.082, -0.042], [0.128, -0.074, 0], [0.092, -0.082, 0.042]], 10), 0.0125, 7), BN);
        for (let k = 0; k < 7; k++) { const a = (k - 3) * 0.3; c.add(box(0.008, 0.018, 0.0105), C.cream, 0.077 + Math.cos(a) * 0.05, -0.094, Math.sin(a) * 0.05, { ry: -a }); }
        for (let k = 0; k < 3; k++) c.add(cyl(0.034, 0.036, 0.03, 9), k % 2 ? BN : BN2, -0.03, -0.12 - k * 0.032, 0);
        keep(c.mesh(BONE, head));
      }
      const jaw = new T.Group(); head.add(jaw); jaw.position.set(-0.005, -0.05, 0);
      {
        const b = new Block(); b.add(tube(curve([[0.0, 0.01, -0.076], [0.02, -0.058, -0.07], [0.09, -0.082, -0.04], [0.122, -0.08, 0], [0.09, -0.082, 0.04], [0.02, -0.058, 0.07], [0.0, 0.01, 0.076]], 24), 0.0185, 8), BN);
        for (let k = 0; k < 7; k++) { const a = (k - 3) * 0.3; b.add(box(0.008, 0.018, 0.0105), C.cream, 0.076 + Math.cos(a) * 0.046, -0.062, Math.sin(a) * 0.046, { ry: -a }); } keep(b.mesh(BONE, jaw));
      }
      const DOWN = V(0, -1, 0), hang = (m, a, b) => { m.position.copy(a); m.quaternion.setFromUnitVectors(DOWN, V(0, 0, 0).subVectors(b, a).normalize()); };
      const fleshy = []; root.traverse((o) => { if (o.isMesh && (o.material === F.ink || o.material === F.two || o.material === F.face)) fleshy.push(o); else if (o.isMesh) for (const k in WHOLE) if (o.material === M[k]) o.material = WHOLE[k]; });      // what he wears as flesh and as bone (the hat) goes through whole
      let short = false;                                  // true while his free forearm and its hand are elsewhere
      function wear(flesh, bone) { fleshy.forEach((m) => { m.visible = flesh; }); bones.forEach((m) => { m.visible = bone; }); if (short) fore[0].visible = handB[0].visible = false; }
      function lack(v) { short = v; }
      function spareArm() {                                 // a second forearm with its hand on, whole, for Caesar and for the way back
        const g = new T.Group(), hand = new T.Mesh(handB[0].geometry, WHOLE.face); hand.position.y = -FORE; hand.scale.setScalar(1.25); g.add(new T.Mesh(fore[0].geometry, WHOLE.face), hand);
        g.children.forEach((m) => { m.castShadow = true; }); return g;
      }

      /* two-bone reach: where the middle joint goes */
      function joint(a, c, l1, l2, pole) {
        const d = V(0, 0, 0).subVectors(c, a); let L = d.length(); const max = (l1 + l2) * 0.998; if (L > max) { c.copy(a).addScaledVector(d, max / L); L = max; } d.normalize();
        const k = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)), p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
        return a.clone().addScaledVector(d, k).addScaledVector(p, h);
      }

      const S = { x: 0, v: 0, dir: 1, yaw: 0, phase: 0, still: 0, amp: 0, hail: 0, arrived: true, cap: 0, act: { pitch: 0, turn: 0, jaw: 0, palm: 0, tap: 0, hop: 0 } };
      const TOZ = V(0, 0, 1);

      /* one foot of the cycle. u in 0..1; on the ground for the first `duty` of
         it, moving back exactly as fast as the body goes forward: no skating */
      function foot(u, duty, reach, lift) {
        if (u < duty) { const t = u / duty; return { x: reach * (1 - 2 * t), y: 0, pitch: t < 0.12 ? 0.32 * (1 - t / 0.12) : t > 0.72 ? -0.75 * Math.pow((t - 0.72) / 0.28, 1.4) : 0, heel: t > 0.72 ? 0.1 * Math.pow((t - 0.72) / 0.28, 1.4) : 0 }; }
        const t = (u - duty) / (1 - duty), e = t * t * (3 - 2 * t); return { x: reach * (-1 + 2 * e), y: lift * Math.sin(Math.PI * Math.pow(t, 0.8)), pitch: mix(-0.75, 0.32, smooth(0, 0.85, t)), heel: 0.1 * (1 - smooth(0, 0.4, t)) };
      }

      function step(dt, target, T0) {
        /* --- where to: turn first, then go --- */
        const gap = target - S.x, far = Math.abs(gap);
        if (far > 0.12) S.dir = Math.sign(gap);
        const wantYaw = S.dir > 0 ? 0 : -Math.PI, moving = far > 0.05;
        // standing still a moment, the walker opens towards the reader
        const rest = S.still > 0.35 ? smooth(0.35, 1.0, S.still) : 0, faceYaw = S.dir > 0 ? (S.quiet ? -1.2 : -0.95) * rest : -Math.PI + 0.75 * rest;
        const yawGoal = moving ? wantYaw : faceYaw, dy = yawGoal - S.yaw, turnRate = moving ? 7.5 : 3.0;
        S.yaw += clamp(dy * Math.min(1, dt * 14), -turnRate * dt, turnRate * dt);
        const aligned = clamp(1 - Math.abs(wantYaw - S.yaw) / 1.25, 0, 1);          // 0 while still turned away
        const top = S.cap ? S.cap : far > SPACING * 1.4 ? Math.min(30, far * 1.25) : 6.4, want = moving ? clamp(far * 2.4, 0.55, top) * aligned : 0;
        S.v += (want - S.v) * Math.min(1, dt * (want > S.v ? 5 : 11));
        let dx = S.v * dt; if (dx >= far) { dx = far; if (far < 0.02) S.v = 0; } S.x += dx * Math.sign(gap || 1);
        S.still = moving ? 0 : S.still + dt;
        if (moving && far > 3) S.arrived = false; if (!moving && !S.arrived) { S.arrived = true; S.hail = S.quiet ? 0 : 2.0; } if (moving) S.hail = Math.min(S.hail, 0.25); S.hail = Math.max(0, S.hail - dt);

        /* --- gait --- */
        const turning = moving ? 1 - aligned : 0, run = smooth(2.6, 5.4, S.v), duty = mix(0.6, 0.38, run), reach = mix(0.3, 0.4, clamp(S.v / 2.2, 0, 1)), cycle = (SIZE * 2 * reach) / duty;
        const along = Math.hypot(1, roadSlope(S.x));
        S.phase = (S.phase + (dx * along) / cycle + turning * dt * 1.5) % 1;
        S.amp += ((moving ? 1 : 0) - S.amp) * Math.min(1, dt * 9);
        const A = S.amp, stepA = A * Math.max(clamp(S.v / 0.7, 0, 1), 0.0), treadA = Math.max(stepA, turning * 0.9 * A);
        const sinP = Math.sin(S.phase * TAU), bob = mix(0.012, 0.045, run) * Math.cos(S.phase * TAU * 2 + (run > 0.5 ? 0.6 : 0)), breathe = Math.sin(T0 * 1.7) * 0.004;
        root.position.set(S.x, roadY(S.x), roadZ(S.x));
        const slope = Math.atan(roadSlope(S.x)); root.rotation.y = S.yaw - slope;
        const hipY = HIP - 0.02 - 0.03 * stepA - 0.03 * run + bob * treadA;
        const lean = 0.05 * stepA + 0.17 * run, H = [], K = [], N = [], back = V(1, 0, 0);
        const yHere = root.position.y, fwd = Math.cos(S.yaw);
        for (let k = 0; k < 2; k++) {                       // 0 right (+z), 1 left (-z)
          const z = k ? -0.095 : 0.095, u = (S.phase + (k ? 0.5 : 0)) % 1, f = foot(u, duty, reach, mix(0.13, 0.27, run));
          const rx = k ? 0.07 : -0.05, fx = mix(rx, f.x * stepA, treadA > 0.01 ? clamp(treadA * 1.6, 0, 1) : 0);
          const ground = clamp((roadY(S.x + fx * fwd * SIZE) - yHere) / SIZE, -0.25, 0.25);
          const ank = V(fx, 0.09 + ground + f.y * treadA + f.heel * stepA, z * mix(1.45, 0.95, stepA)), hip = V(-0.005, hipY, z);
          const kn = joint(hip, ank, THIGH, SHIN, V(1, 0, z * 1.2)); legs[k](hip, kn, ank, TOZ); hang(femur[k], hip, kn); hang(shin[k], kn, ank);
          boots[k].position.copy(ank); boots[k].rotation.set(0, (k ? 0.16 : -0.16) * (1 - stepA * 0.7), f.pitch * stepA, 'YZX'); footB[k].position.copy(ank); footB[k].quaternion.copy(boots[k].quaternion); H.push(hip); K.push(kn); N.push(ank);
        }
        drapeTail(H, K, N, hipY, -0.02 * stepA);
        const act = S.act; body.position.set(0, hipY + act.hop, 0); body.rotation.set(0, 0.13 * sinP * stepA, -lean + act.pitch * 0.22, 'YXZ'); body.scale.set(1, 1 + breathe, 1);
        const look = S.still > 1.5 ? 0.34 * Math.sin(T0 * 0.45) * smooth(1.5, 3, S.still) : 0; head.rotation.set(0, -0.1 * sinP * stepA + look * (1 - Math.min(1, Math.abs(act.pitch) + act.palm)) + act.turn, act.pitch + lean * 0.75 + 0.02 * Math.cos(S.phase * TAU * 2) * stepA);
        jaw.rotation.z = -act.jaw; hat.position.y = 0.092 + act.jaw * 0.09 + 0.008 * run * Math.max(0, -Math.cos(S.phase * TAU * 2)); body.updateMatrix();

        /* arms. The left hand carries the staff, which strikes the road with the right foot */
        const sh = [V(0, 0.45, 0.165), V(0, 0.45, -0.165)].map((p) => p.applyMatrix4(body.matrix)), elbowBack = V(-1, -0.35, 0);
        const hail = smooth(0, 0.35, S.hail) * smooth(0, 0.3, 2.0 - S.hail) * (1 - A), swing = -Math.cos((S.phase - duty / 2 + 0.25 - 0.25) * TAU);
        const w0 = V(0.05 + swing * mix(0.2, 0.24, run) * stepA + 0.12 * run, mix(0.86, 0.9, stepA) + 0.06 * Math.max(0, swing) * stepA + 0.22 * run, 0.295 - 0.05 * run), brimP = V(0.19, 0.83, 0.15).applyMatrix4(body.matrix); w0.lerp(brimP, hail); w0.lerp(V(0.36, 1.16 + act.hop, 0.17), act.palm);
        const e0 = joint(sh[0], w0, ARM, FORE, V(-1, -0.35, 0).lerp(V(0.2, -0.4, 1), hail)); arms[0](sh[0], e0, w0, V(0, 0, 1));
        const sf = foot((S.phase + 0.02) % 1, duty, reach * 0.8, 0.17), base = V(0.24 + sf.x * stepA, sf.y * stepA + 0.3 * run * stepA + act.tap, -0.36), grip = V(0.25 + sf.x * 0.3 * stepA, 1.2 + bob * A + act.tap * 0.3 + sf.y * 0.5 * stepA + 0.05 * run, -0.31);
        const e1 = joint(sh[1], grip, ARM, FORE, V(-0.6, -1, -0.5)); arms[1](sh[1], e1, grip, V(0, 0, 1));
        staff.position.copy(base); staff.quaternion.setFromUnitVectors(V(0, 1, 0), V(0, 0, 0).subVectors(V(grip.x + 0.045, grip.y, grip.z - 0.02), base).normalize()).multiply(tmpQ.setFromAxisAngle(V(0, 1, 0), -S.yaw + slope));
        [[0, e0, w0], [1, e1, grip]].forEach(([k, e, w]) => { const d = V(0, 0, 0).subVectors(w, e).normalize(); hands[k].position.copy(w); hands[k].quaternion.setFromUnitVectors(V(0, -1, 0), k ? d.clone().lerp(V(1, -0.2, 0), 0.5).normalize() : d); handB[k].position.copy(w); handB[k].quaternion.copy(hands[k].quaternion); });
        hang(humerus[0], sh[0], e0); hang(fore[0], e0, w0); hang(humerus[1], sh[1], e1); hang(fore[1], e1, grip);
        return moving || S.hail > 0 || S.still < 1.6;
      }
      return { S, step, root, staff, wear, lack, spareArm, fore: fore[0], joint, foot };
    })();

    /* ==== Caesar ============================================================= */
    /* The German shepherd who follows the walker: tan and cream, a grizzled dark
       saddle, rust ears and tail, a black muzzle gone grey at the chin, a brown
       collar. He trots behind, and sits by the staff when the walker stops. He
       takes no part in the portal's joke: he comes through it whole. */
    /* Caesar, measured from his photographs: sitting, his head is about a third of his height and the collar
       two thirds of the way up; standing, his coat is some .6 of the height at the shoulder deep */
    const caesar = (function () {
      const SIZE = 1.27, root = new T.Group(); scene.add(root); root.scale.setScalar(SIZE);
      const TAN = '#cf9250', RUST = '#b4652b', CREAM = '#e6c691', DARK = '#40332a', GRIZ = '#8f7b60', MASK = '#2b221d', GREY = '#a39a8b', { joint, foot } = walker;
      /* a furred tube, refilled each frame; paint(u along, s: 1 top .. -1 under, n: noise) */
      function hose(rad, seg, shag, paint, mat = WHOLE.two) {
        const n = rad.length, g = new T.BufferGeometry(), pos = new Float32Array(n * (seg + 1) * 3), nor = new Float32Array(pos.length), col = [], hc = [], w = [];
        for (let k = 0; k < n; k++) for (let j = 0; j <= seg; j++) {
          const a = ((j % seg) / seg) * TAU, u = k / (n - 1), nz = noise(k * 1.7 + rad[0] * 90, (j % seg) * 1.9 + 7); tmpC.set(paint(u, Math.sin(a), nz)); col.push(tmpC.r, tmpC.g, tmpC.b);
          hc.push((j / seg) * 0.9 + u * 0.22); w.push(1 + shag * (nz - 0.4) * 2);
        }
        g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setAttribute('hc', new T.Float32BufferAttribute(hc, 1)); g.setIndex(tubeIndex(n, seg));
        const m = new T.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; root.add(m);
        const fill = (pts, ref) => {
          fillTube(pos, nor, pts, rad, seg, ref);
          if (shag) for (let k = 0, o = 0; k < n; k++) for (let j = 0; j <= seg; j++, o += 3) { const q = w[o / 3], c = pts[k]; pos[o] = c.x + (pos[o] - c.x) * q; pos[o + 1] = c.y + (pos[o + 1] - c.y) * q; pos[o + 2] = c.z + (pos[o + 2] - c.z) * q; }
          g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
        };
        return Object.assign(fill, { pos, nor, n, seg });
      }
      /* locks of fur lying on a hose, root towards the head, tip towards the tail; each is [u, angle, length in u, half its width, lift] */
      function pelt(on, locks, paint) {
        const SHAPE = [[0, -0.8, 0.1], [0, 0.8, 0.1], [0.45, -1, 0.45], [0.45, 1, 0.45], [0.8, -0.5, 0.8], [0.8, 0.5, 0.8], [1, 0, 1]], FACE = [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6];
        const N = locks.length * 7, pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), col = [], hc = [], idx = [], at = [];
        locks.forEach(([u, a, len, wide, lift], n) => {
          const q = noise(n * 3.1, u * 40 + 5), c = paint(u - len * 0.3, Math.sin(a), q); FACE.forEach((f) => idx.push(n * 7 + f));
          SHAPE.forEach(([along, side, up]) => { const v = clamp(u - along * len, 0, 1) * (on.n - 1), w = ((((a + side * wide) / TAU) % 1) + 1) % 1 * on.seg, k = Math.min(on.n - 2, Math.floor(v)), j = Math.min(on.seg - 1, Math.floor(w)); at.push([k, j, v - k, w - j, up * lift]); tmpC.set(c).multiplyScalar(1 - 0.12 * along + 0.1 * (q - 0.5)); col.push(tmpC.r, tmpC.g, tmpC.b); hc.push(a * 0.15 + u * 0.22); });
        });
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setAttribute('hc', new T.Float32BufferAttribute(hc, 1)); g.setIndex(idx);
        const m = new T.Mesh(g, WHOLE.ear); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; root.add(m);
        return () => {
          const row = (on.seg + 1) * 3;
          for (let i = 0, o = 0; i < N; i++, o += 3) {
            const [k, j, fv, fw, up] = at[i], e = k * row + j * 3;
            for (let c = 0; c < 3; c++) { const mixed = (A) => mix(mix(A[e + c], A[e + c + 3], fw), mix(A[e + c + row], A[e + c + row + 3], fw), fv); nor[o + c] = mixed(on.nor); pos[o + c] = mixed(on.pos) + nor[o + c] * up; }
          }
          g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
        };
      }
      const smoothPts = (pts, n) => new T.CatmullRomCurve3(pts, false, 'centripetal').getPoints(n - 1);
      const trunk = hose([0.03, 0.13, 0.18, 0.2, 0.208, 0.212, 0.216, 0.224, 0.232, 0.236, 0.226, 0.196, 0.14, 0.03], 22, 0.07, (u, s, n) => (s > 0.12 + n * 0.35 - (u > 0.3 && u < 0.66 ? 0.32 : 0) && u > 0.14 && u < 0.94 ? (n > 0.6 ? GRIZ : DARK) : s < -0.55 || u > 0.93 ? CREAM : u < 0.2 ? RUST : TAN), WHOLE.ear);
      /* a mane: one coat from his ears and cheeks down into chest and shoulders, hardly drawn in where the collar sits, his head sunk in the top of it */
      const COLLAR = 0.5, coat = (u, s, n) => (u < COLLAR
        ? s > 0.2 + n * 0.25 ? (n > 0.55 ? GRIZ : DARK) : s > -0.45 + n * 0.25 ? (n > 0.6 ? '#d69c5b' : TAN) : n > 0.65 ? '#dcb67c' : CREAM
        : s > 0.4 + n * 0.25 ? (u < 0.74 && n > 0.45 ? (n > 0.6 ? GRIZ : DARK) : RUST) : s > -0.4 + n * 0.25 ? (n > 0.6 ? '#d69c5b' : TAN) : n > 0.65 ? '#dcb67c' : CREAM);
      const neck = hose([0.13, 0.21, 0.244, 0.25, 0.236, 0.206, 0.178, 0.18, 0.184, 0.18, 0.166, 0.142, 0.095], 26, 0.03, coat, WHOLE.ear);
      const fur = [];
      for (const [u, n, len, lift] of [[0.24, 20, 0.18, 0.03], [0.32, 22, 0.19, 0.036], [0.4, 22, 0.18, 0.034], [0.47, 21, 0.15, 0.026], [0.63, 21, 0.13, 0.026], [0.7, 21, 0.17, 0.038], [0.77, 20, 0.18, 0.044], [0.84, 19, 0.18, 0.048], [0.91, 18, 0.17, 0.048], [0.97, 16, 0.15, 0.042]])
        for (let k = 0; k < n; k++) { const q = noise(k * 2.3 + u * 90, u * 31 + 2), q2 = noise(k * 1.7 + 9, u * 57); fur.push([u + (q - 0.5) * 0.04, ((k + (fur.length % 2) * 0.5 + (q2 - 0.5) * 0.6) / n) * TAU, len * (0.75 + 0.5 * q2), (TAU / n) * (0.42 + 0.2 * q), lift * (0.6 + 0.8 * q)]); }
      for (const f of fur) f[4] *= 1 - 0.75 * smooth(0.2, 0.8, Math.sin(f[1])) * smooth(0.74, 0.86, f[0]);      // flat behind the ears
      const mane = pelt(neck, fur, coat);
      const brush = hose([0.045, 0.07, 0.092, 0.112, 0.124, 0.122, 0.104, 0.07, 0.008], 12, 0.18, (u, s, n) => (s > 0.2 && u < 0.6 && n > 0.35 ? DARK : n > 0.72 ? TAN : RUST), WHOLE.ear);
      const fronts = [0, 1].map(() => hose([0.088, 0.094, 0.078, 0.058, 0.048, 0.043, 0.041, 0.044], 10, 0.02, (u) => (u < 0.55 ? TAN : CREAM), WHOLE.ear));
      const hinds = [0, 1].map(() => hose([0.11, 0.158, 0.148, 0.106, 0.064, 0.05, 0.045, 0.041, 0.04, 0.044], 12, 0.03, (u, s, n) => (u < 0.25 && n > 0.6 ? RUST : u < 0.62 ? TAN : CREAM), WHOLE.ear));
      const paws = [0, 1, 2, 3].map(() => {
        const b = new Block(); b.add(ball(0.048, 12), CREAM, 0.022, 0.0, 0, { s: [1.45, 0.72, 1.02] }); for (let k = 0; k < 4; k++) { const z = (k - 1.5) * 0.024; b.add(ball(0.0165, 8), CREAM, 0.08 - Math.abs(k - 1.5) * 0.008, -0.008, z, { s: [1.2, 0.95, 0.9] }); b.add(ball(0.006, 6), MASK, 0.101 - Math.abs(k - 1.5) * 0.008, -0.013, z); }
        return b.mesh(WHOLE.face, root);
      });
      const collar = new Block().add(new T.TorusGeometry(0.19, 0.0125, 8, 40), '#5a3420', 0, 0, 0, { rx: Math.PI / 2, s: [1, 1, 1.7] }).add(tube([[0.195, 0, 0.03], [0.217, -0.018, 0.05], [0.231, -0.056, 0.062]], [0.011, 0.013, 0.009], 6), '#5a3420').add(box(0.014, 0.036, 0.036), C.brass, 0.202, 0, 0).mesh(WHOLE.face, root);

      const head = new T.Group(), jaw = new T.Group(); root.add(head); head.scale.set(0.92, 1.05, 1.16); head.add(jaw); jaw.position.set(0.045, -0.035, 0);
      {
        const b = new Block();
        const skull = new T.SphereGeometry(0.106, 30, 22), dome = (p) => (p.y > 0.03 && p.x < 0.07 ? RUST : p.x > 0.05 && Math.abs(p.z) < 0.03 && p.y > -0.01 ? '#8a5228' : p.y < -0.015 && p.x > 0.03 ? CREAM : Math.abs(p.z) > 0.07 && p.x > -0.02 ? '#dcb074' : TAN);
        b.add(skull, dome, 0, 0, 0, { s: [1.08, 0.9, 0.98] });
        for (const d of [-1, 1]) { b.add(ball(0.066, 14), (p) => (p.x > 0.02 ? CREAM : '#dcb074'), 0.012, -0.036, d * 0.056, { s: [1.05, 0.9, 0.85] }); b.add(new T.ConeGeometry(0.05, 0.13, 7), CREAM, -0.05, -0.075, d * 0.07, { rz: -0.9, rx: d * 0.25 }); }
        // the muzzle: black, the chin and lips gone grey
        b.add(tube([[0.055, -0.008, 0], [0.1, -0.012, 0], [0.16, -0.022, 0], [0.215, -0.03, 0], [0.238, -0.032, 0]], [0.062, 0.057, 0.046, 0.04, 0.022], 14), (p) => (p.x < 0.085 ? TAN : p.y > 0.008 && p.x < 0.13 ? '#6b4426' : MASK));
        b.add(ball(0.0215, 12), '#0f0b0a', 0.243, -0.014, 0, { s: [0.95, 0.85, 1.15] });
        for (const d of [-1, 1]) {
          for (let k = 0; k < 4; k++) b.add(ball(0.0085, 6), GREY, 0.15 + k * 0.02, -0.052 - k * 0.002, d * (0.034 - k * 0.003), { s: [1.4, 0.8, 0.6] });
          b.add(ball(0.0195, 12), '#1a120e', 0.083, 0.024, d * 0.054, { s: [0.85, 0.82, 1.1] }); b.add(ball(0.0115, 10), '#6d3d1a', 0.094, 0.025, d * 0.058, { s: [0.7, 0.95, 1] }); b.add(ball(0.0045, 6), '#fff6e2', 0.1, 0.031, d * 0.058);
          b.add(tube(curve([[0.1, 0.047, d * 0.03], [0.088, 0.057, d * 0.05], [0.058, 0.046, d * 0.075]], 6), [0.005, 0.009, 0.01, 0.009, 0.008, 0.007, 0.004], 6), '#7c4a24');
        }
        b.mesh(WHOLE.face, head).receiveShadow = false;
      }
      /* tall ears; the left one folds at its tip */
      const ears = [-1, 1].map((d) => {
        const s = new T.Shape(); s.moveTo(-0.062, 0); s.quadraticCurveTo(-0.07, 0.1, -0.006, 0.17); s.quadraticCurveTo(0.062, 0.1, 0.06, 0); s.closePath();
        const out = new T.ShapeGeometry(s, 10), cup = (g, k, off) => { const P = g.attributes.position; for (let i = 0; i < P.count; i++) { let x = P.getX(i), y = P.getY(i), z = off - k * (1 - Math.pow(x / 0.066, 2)) * (1 - y / 0.2); if (d < 0 && y > 0.115) { const q = y - 0.115; y = 0.115 + q * 0.35; z += q * 1.05; } P.setXYZ(i, x, y, z); } g.computeVertexNormals(); return g; };
        const e = new T.Group(), b = new Block(); b.add(cup(out, 0.032, 0), RUST); b.add(cup(new T.ShapeGeometry(s, 10), 0.03, 0.006), '#e0b595', 0, 0.006, 0.004, { s: [0.72, 0.86, 1] });
        b.mesh(WHOLE.ear, e); e.position.set(-0.03, 0.06, d * 0.06); e.rotation.set(d * 0.16, Math.PI / 2 - d * 0.85, 0, 'YXZ'); head.add(e); return e;
      });
      {
        const b = new Block(); b.add(tube([[0, -0.012, 0], [0.06, -0.024, 0], [0.12, -0.028, 0], [0.165, -0.026, 0]], [0.034, 0.033, 0.027, 0.015], 10), (p) => (p.x > 0.09 ? GREY : MASK));
        b.mesh(WHOLE.face, jaw);
      }
      const tongue = new Block().add(tube(curve([[0.05, 0.0, 0], [0.12, 0.004, 0], [0.172, -0.004, 0.004], [0.192, -0.04, 0.008], [0.192, -0.07, 0.01]], 14), [0.012, 0.016, 0.019, 0.02, 0.021, 0.022, 0.022, 0.022, 0.022, 0.022, 0.022, 0.021, 0.019, 0.015, 0.006], 9), '#d9778c', 0, 0, 0, { s: [1, 1, 1.05] }).mesh(WHOLE.face, jaw);
      const bone = walker.spareArm(); head.add(bone); bone.scale.setScalar(1.05); bone.position.set(0.215, -0.05, -0.16); bone.rotation.set(-Math.PI / 2 + 0.12, 0, 0.42, 'YXZ'); bone.visible = false;      // the walker's forearm, held across, the hand on his right

      const D = { x: 0, v: 0, dir: 1, yaw: -0.6, phase: 0, amp: 0, sit: 1, still: 9, wag: 0, look: 0, up: 0, tilt: 0, z: 0.42 };
      const BESIDE = 1.2, BEHIND = 1.35, UP = V(-0.45, 1, 0), v3 = (a, b, t) => V(mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)), Y = V(0, 1, 0), X = V(1, 0, 0);
      function put(x) { D.x = x + BESIDE; D.v = 0; D.sit = 1; D.amp = 0; D.still = 9; D.dir = 1; D.yaw = -0.6; }
      /* W: the walker's state; to: where the walker is going; awe: the walker is up to something; heel: close behind, through a portal */
      function step(dt, W, to, awe, T0, heel) {
        /* he follows: up when the walker is off, waits to be passed, falls in behind, and comes round to sit alongside */
        const left = to - W.x, going = Math.abs(left) > 1.3 || !!heel, way = heel || Math.sign(left) || 1;
        let want = going ? W.x - way * (heel ? 0.85 : BEHIND) : W.x + BESIDE; if (going && (want - D.x) * way < 0) want = D.x;
        const gap = want - D.x, far = Math.abs(gap);
        const moving = far > (D.sit > 0.5 ? 0.25 : 0.06); if (far > 0.12) D.dir = Math.sign(gap); else if (going) D.dir = way;
        const face = moving || going ? (D.dir > 0 ? 0 : -Math.PI) : W.dir > 0 ? -0.62 : -Math.PI + 0.62, turn = face - D.yaw;
        D.yaw += clamp(turn * Math.min(1, dt * 10), -6.5 * dt, 6.5 * dt); const aligned = clamp(1 - Math.abs((D.dir > 0 ? 0 : -Math.PI) - D.yaw) / 1.3, 0, 1);
        D.sit += clamp((!moving && !going && D.still > 0.35 ? 1 : 0) - D.sit, -dt * 4.5, dt * 2.6); D.still = moving ? 0 : D.still + dt;
        const speed = moving ? clamp((going && want !== D.x ? W.v * 0.95 : 0) + far * 2.8, 0.5, 8.4) * aligned * (1 - D.sit) : 0; D.v += (speed - D.v) * Math.min(1, dt * (speed > D.v ? 6 : 10));
        let dx = Math.min(D.v * dt, far); D.x += dx * Math.sign(gap || 1);
        const run = smooth(2.2, 5.5, D.v), duty = mix(0.56, 0.4, run), reach = mix(0.17, 0.3, clamp(D.v / 4.5, 0, 1)), sl = roadSlope(D.x); D.phase = (D.phase + (dx * Math.hypot(1, sl) * duty) / (SIZE * 2 * reach) + (moving || going ? 1 - aligned : 0) * dt * 1.4) % 1;
        D.amp += ((moving ? 1 : 0) - D.amp) * Math.min(1, dt * 9);
        const A = D.amp, go = A * clamp(D.v / 0.6, 0, 1), s = D.sit * D.sit * (3 - 2 * D.sit), br = Math.sin(T0 * 5.2) * (1 - 0.6 * go), bob = 0.022 * go * Math.cos(D.phase * TAU * 2 + 0.6);
        D.z += ((heel && (W.x - D.x) * way > 0.6 ? 0.12 : 0.42) - D.z) * Math.min(1, dt * 5); const depth = D.z; root.position.set(D.x, roadY(D.x), roadZ(D.x) + depth); root.rotation.set(0, D.yaw - Math.atan(sl), 0);

        /* the back: level when standing, reared up when sitting */
        const stand = [[-0.46, 0.53, 0], [-0.35, 0.56, 0], [-0.15, 0.56, 0], [0.06, 0.545, 0], [0.22, 0.55, 0], [0.36, 0.58, 0]], seat = [[-0.31, 0.12, 0], [-0.27, 0.215, 0], [-0.18, 0.35, 0], [-0.08, 0.47, 0], [0.01, 0.57, 0], [0.07, 0.66, 0]];
        const spine = stand.map((p, k) => { const q = v3(p, seat[k], s); q.y += bob * (k < 3 ? 1 : -0.7) + 0.003 * br * (k > 2 ? 1 : 0); return q; });
        trunk(smoothPts(spine, 14), UP);
        const nb = v3([0.13, 0.5, 0], [-0.02, 0.46, 0], s), hb = v3([0.49, 0.74, 0], [0.185, 0.885, 0], s); hb.y += -bob * 0.8 + 0.004 * br - 0.05 * run; hb.x += 0.04 * run;
        const nm = v3([0.3, 0.59, 0], [0.06, 0.66, 0], s), np = smoothPts([nb, nm, hb], 13); neck(np, UP); mane();
        const nd = V(0, 0, 0).subVectors(np[7], np[5]).normalize(); collar.position.copy(np[6]); collar.quaternion.setFromUnitVectors(Y, nd);

        /* the head: ahead on the road; at rest at the reader, now and then up at the walker */
        const beat = (T0 * 0.13) % 1, show = bone.visible && !going, upAt = show ? 0 : awe ? 1 : smooth(0.55, 0.6, beat) * (1 - smooth(0.8, 0.85, beat)), k = Math.min(1, dt * 7), side = W.x < D.x ? 1 : -1;
        const toWalker = Math.atan2(depth, (W.x - D.x) || 0.01) - D.yaw, yawTo = clamp(Math.atan2(Math.sin(toWalker), Math.cos(toWalker)), -1.35, 1.35);
        D.look += (s * mix(-0.5 + 0.25 * Math.sin(T0 * 0.31), yawTo, upAt) - D.look) * k; D.up += (s * upAt * 0.42 - D.up) * k; D.tilt += (s * (awe ? 0.34 * side : 0.1 * Math.sin(T0 * 0.23)) - D.tilt) * k;
        head.position.copy(hb).add(V(0.045, mix(0.02, -0.008, s), 0)); head.rotation.set(D.tilt, D.look, D.up - 0.1 * (1 - s) - 0.02 * br * s, 'YXZ');
        tongue.visible = !bone.visible; jaw.rotation.z = -(bone.visible ? 0.2 : awe ? 0.08 : 0.3 + 0.05 * br); ears.forEach((e, n) => { e.rotation.x = (n ? 1 : -1) * 0.16 - 0.3 * run + 0.02 * br; });

        /* legs: the diagonal pairs go together */
        for (let n = 0; n < 2; n++) {
          const z = n ? -0.112 : 0.112;
          for (let hind = 0; hind < 2; hind++) {
            const f = foot((D.phase + (n ^ hind ? 0.5 : 0)) % 1, duty, reach, mix(0.09, 0.15, run)), fx = f.x * go, fy = (f.y + f.heel * 0.5) * A;
            if (!hind) {
              const sh = v3([0.23, 0.5, z], [0.07, 0.47, z * 1.05], s), paw = v3([0.25 + fx, 0.036 + fy, z * (1 - 0.25 * go)], [0.235 + (n ? 0.03 : 0), 0.036, z * 0.95], s), wrist = V(paw.x - 0.02 - 0.05 * f.y * 5 * A, paw.y + 0.07, paw.z);
              const el = joint(sh, wrist, 0.23, 0.215, V(-1, 0.1, 0)); fronts[n](smoothPts([sh, el, wrist, paw], 8), X); paws[n].position.copy(paw); paws[n].rotation.set(0, 0, f.pitch * go * 0.7);
            } else {
              const hip = v3([-0.29, 0.5, z * 0.95], [-0.16, 0.2, z * 1.25], s), paw = v3([-0.34 + fx, 0.036 + fy, z * (1 - 0.2 * go)], [0.07, 0.036, z * 2.0], s), hock = V(paw.x + mix(-0.075 - 0.05 * f.y * 5 * A, -0.2, s), paw.y + mix(0.165, 0.035, s), mix(paw.z, z * 1.55, s));
              const kn = joint(hip, hock, 0.235, 0.235, V(1, 0.35, z * 2.2 * s)); hinds[n](smoothPts([hip, kn, hock, paw], 10), X); paws[2 + n].position.copy(paw); paws[2 + n].rotation.set(0, 0, f.pitch * go * 0.7);
            }
          }
        }

        /* the tail: down in a curve, swinging; swept along the ground when he sits */
        D.wag += dt * (awe ? 5 : W.hail > 0 ? 15 : 7); const wag = Math.sin(D.wag) * (W.hail > 0 ? 0.13 : 0.07);
        const down = [[-0.47, 0.56, 0], [-0.56, 0.52, wag * 0.4], [-0.64, 0.43 + 0.13 * run, wag], [-0.71, 0.32 + 0.22 * run, wag * 1.8], [-0.79, 0.27 + 0.27 * run, wag * 2.4]], swept = [[-0.29, 0.1, 0], [-0.42, 0.075, 0.03 + wag * 0.5], [-0.54, 0.08, 0.09 + wag * 1.2], [-0.64, 0.08, 0.17 + wag * 2], [-0.7, 0.085, 0.27 + wag * 2.6]];
        brush(smoothPts(down.map((p, i) => v3(p, swept[i], s)), 9), UP);
        return moving || D.sit < 1;
      }
      return { D, step, put, root, bone };
    })();

    /* ==== the portal ========================================================= */
    /* A hoop with a throat behind it and a window at the end of the throat. The
       window is a hole in this picture: paint() prints the other place first, from
       the same eye, and this one over it. So it is looked through, not at. */
    const PR = 1.72, TILT = 0.74, DEEP = 0.3, WIN = 0.8, OUT = 2.15, IN = 1.9;      // radius; how far its face is turned to the reader; throat and window, in radii; road before it and after it
    const portal = new T.Group(), hoop = new T.Group(); portal.visible = false; scene.add(portal); portal.add(hoop);
    {
      const pos = [], tint = [], idx = [], N = 72, R = 5, throat = new Block(), win = new Block(), b = new Block();
      for (let t = 0; t <= R; t++) for (let k = 0; k <= N; k++) { const u = t / R, a = (k / N) * TAU, q = mix(1, WIN, u), f = 1 - 0.5 * u; pos.push(Math.cos(a) * q, Math.sin(a) * q - (1 - q), -DEEP * u); tint.push([Math.cos(a) * f * 0.5 + 0.5, Math.sin(a) * f * 0.5 + 0.5]); }
      for (let t = 0; t < R; t++) for (let k = 0; k < N; k++) { const a = t * (N + 1) + k, c = a + N + 1; idx.push(a, a + 1, c, c, a + 1, c + 1); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      throat.add(g, (p, k) => new T.Color(tint[k][0], tint[k][1], 0)).mesh(M.portal, portal, false);
      win.add(new T.CircleGeometry(WIN * 1.005, 72), C.ink, 0, WIN - 1, -DEEP).mesh(M.gate, portal, false);
      b.add(new T.TorusGeometry(1.03, 0.062, 12, 96), '#cc291a'); b.add(new T.TorusGeometry(0.985, 0.022, 8, 96), C.gold, 0, 0, 0.045);
      for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU; b.add(ball(k % 4 ? 0.036 : 0.056, 10), C.gold, Math.cos(a) * 1.045, Math.sin(a) * 1.045, 0.045, { s: [1, 1, 0.8] }); }
      b.mesh(M.ink, hoop);
    }
    const loose = walker.spareArm(); scene.add(loose); loose.visible = false;       // the arm on its way home
    const ringB = new Block(); ringB.add(new T.TorusGeometry(1, 0.05, 6, 40), C.gold, 0, 0, 0, { rx: Math.PI / 2 }); const ring = ringB.mesh(M.flat, scene, false); ring.visible = false;
    const L = { on: '', t: 0, dir: 1, px: 0, to: 0, shift: 0, wipe: -1, open: 0, act: -1, grow: -1, hits: 0, ring: 9, cb: null, zo: 0, yo: 0, dz: 0, dy: 0, view: 0, side: 0, bone: 0, fly: 0 };      // side: 0 before the threshold, 1 past it; bone: 1 in Caesar's mouth, 2 on its way back
    const key = (t, ...k) => { for (let j = k.length - 1; j >= 0; j--) if (t >= k[j][0]) { const a = k[j], b = k[j + 1]; return b ? mix(a[1], b[1], smooth(a[0], b[0], t)) : a[1]; } return k[0][1]; };
    const setCut = (c) => uCut.value.set(c[0], c[1], c[2], c[3]);
    function standPortal(x) {                               // the hoop, its window at x on the road, and the cut that goes with it
      const o = Math.max(0.001, L.open), nx = L.dir * Math.cos(TILT), nz = -Math.sin(TILT), z = roadZ(x), ry = Math.atan2(-nx, -nz);
      portal.visible = L.open > 0.01; portal.scale.setScalar(PR * o); hoop.rotation.z = time * 0.7;
      portal.position.set(x - nx * DEEP * PR * o, roadY(x) + PR * 0.94 * mix(1, o, 0.4), z - nz * DEEP * PR * o); portal.rotation.set(0, ry - L.dir * 2.4 * Math.pow(1 - Math.min(1, L.t / 0.4), 2), 0);
      if (L.wipe >= 0) {                                    // then it turns to the reader and comes past them
        const e = smooth(0, 1, L.wipe), to = camera.position, from = portal.position.clone(), d = from.distanceTo(to), left = Math.pow(0.16 / d, Math.pow(e, 1.3)), face = Math.atan2(to.x - from.x, to.z - from.z);
        portal.position.copy(to).lerp(from, left); portal.position.y += 0.3 * e; portal.rotation.y = ry + (face - ry) * smooth(0, 0.6, e);
      }
      setCut([nx, 0, nz, nx * x + nz * z]);
    }
    function leap(k, cb) {
      if (L.on) return false; const S = walker.S; L.on = 'open'; L.cb = cb || {}; L.to = k * SPACING; L.dir = L.to >= S.x ? 1 : -1; L.t = 0; L.wipe = -1; L.act = -1; L.grow = -1; L.open = 0; uEdge.value = 0; Object.assign(S.act, { pitch: 0, turn: 0, jaw: 0, palm: 0, tap: 0, hop: 0 });
      L.px = S.x + L.dir * OUT; L.shift = L.to - L.dir * IN - L.px; L.side = 0; L.bone = 1; loose.visible = false; S.hail = 0; S.quiet = true; S.cap = 4.6; goal = S.x; walker.wear(true, true); return true;
    }
    /* runs before the walker each step */
    function leapStep(dt) {
      const S = walker.S; L.t += dt; L.view += ((L.on ? 1 : 0) - L.view) * (1 - Math.exp(-dt * 4)); { const q = Math.exp(-dt * 1.8); L.zo *= q; L.yo *= q; }
      if (L.on === 'open') { L.open = key(L.t, [0, 0], [0.28, 1.07], [0.4, 1]); if (L.t > 0.12) { L.on = 'walk'; goal = L.px + L.dir * 4; } }
      else if (L.on === 'walk') {
        L.open = key(L.t, [0, 0], [0.28, 1.07], [0.4, 1]);
        S.cap = Math.abs(S.x - L.px) < 0.6 ? 3.2 : 4.6;     // slower across the threshold: this is the moment to see
        if (!L.side && (S.x - L.px) * L.dir > 0.1) {       // half in, half out: from here on he is counted in the new place
          S.x += L.shift; caesar.D.x += L.shift; cam.x += L.shift; L.px += L.shift; goal = L.to; L.side = 1; L.since = L.t; if (L.cb.swap) L.cb.swap();
        }
        if (L.side && ((caesar.D.x - L.px) * L.dir > 0.3 || L.t - L.since > 0.9)) { L.on = 'wipe'; L.wipe = 0; }      // Caesar is in too
      } else if (L.on === 'wipe') { L.wipe += dt / 0.48; if (L.wipe >= 1) { L.wipe = -1; L.on = ''; L.act = 0; L.open = 0; L.zo += L.dz; L.yo += L.dy; portal.visible = false; setCut(ALL_BONE); walker.lack(true); walker.wear(false, true); if (L.cb.arrive) L.cb.arrive(); } }

      /* the double take: down, up, down again, a look at the reader; then tap, tap */
      if (L.act >= 0) {
        const A = S.act; if (S.still > 0.25 && !L.act) S.dir = 1; if (S.still > 0.25 || L.act > 0) L.act += dt * (L.act < 3.3 ? 2 : 1);   // the looking runs at double time, the taps do not
        const t = L.act;
        A.pitch = key(t, [0.25, 0], [0.6, -0.78], [1.15, -0.78], [1.5, 0.08], [1.72, 0.08], [1.95, -0.7], [2.3, -0.7], [2.5, 0.05], [3.3, 0.05], [3.5, -0.2], [4.5, -0.2], [4.9, 0.05], [5.2, 0]);
        A.turn = -S.dir * key(t, [1.15, 0], [1.4, -0.3], [1.75, -0.3], [1.95, 0], [2.3, 0], [2.48, 0.36], [3.25, 0.36], [3.5, 0]);
        A.jaw = key(t, [2.35, 0], [2.52, 0.62], [3.1, 0.55], [3.25, 0]) + (t > 2.55 && t < 3.1 ? 0.06 * Math.sin(t * 23) : 0);
        A.palm = key(t, [0.35, 0], [0.75, 1], [2.3, 1], [2.75, 0]);
        A.tap = key(t, [3.3, 0], [3.55, 0.2], [3.62, 0.2]) * (t < 3.62 ? 1 : 0) + (t >= 3.62 && t < 3.74 ? 0.2 * (1 - (t - 3.62) / 0.12) : 0) + (t > 3.86 && t < 4.12 ? key(t, [3.86, 0], [4.08, 0.25], [4.12, 0.25]) : 0) + (t >= 4.12 && t < 4.24 ? 0.25 * (1 - (t - 4.12) / 0.12) : 0);
        const since = t > 4.24 ? t - 4.24 : t > 3.74 ? t - 3.74 : t > 2.45 ? t - 2.45 : 9; A.hop = 0.055 * Math.max(0, Math.sin(Math.min(since, 0.24) / 0.24 * Math.PI));
        const hits = t > 4.24 ? 2 : t > 3.74 ? 1 : 0; if (hits > L.hits) { L.ring = 0; if (hits === 2) { L.grow = 0; L.rate = 1; } } L.hits = hits;   // once, as the second tap lands
        if (t > 5.3) { L.act = -1; L.hits = 0; S.hail = 2.0; S.quiet = false; S.cap = 0; }
        else if (Math.abs(goal - S.x) > 0.3 && t > 0) skipAct();   // the reader has moved on: dress on the way
      }
      if (L.grow >= 0) {
        if (L.grow === 0) walker.wear(true, true);
        L.grow += dt * L.rate; const g = Math.min(1, L.grow); uEdge.value = 1 - smooth(0.9, 1, g); setCut([0, 1, 0, roadY(S.x) - 0.05 + smooth(0, 1, g) * 3.1]);
        if (g >= 1) { L.grow = -1; uEdge.value = 0; setCut(ALL_FLESH); walker.wear(true, false); }
      }
      /* the bone: Caesar gives it up at the first tap, or at once if the reader has moved on */
      if (L.bone === 1 && !L.on && (L.hits > 0 || L.grow >= 0)) { L.bone = 2; L.fly = 0; caesar.bone.matrixWorld.decompose(L.from = V(0, 0, 0), L.turn = new T.Quaternion(), L.size = V(1, 1, 1)); loose.visible = true; }
      if (L.bone === 2) {
        L.fly += dt / 0.4; const f = Math.min(1, L.fly), a = V(0, 0, 0), q = new T.Quaternion(), z = V(1, 1, 1); walker.fore.updateWorldMatrix(true, false); walker.fore.matrixWorld.decompose(a, q, z); loose.position.copy(L.from).lerp(a, f); loose.position.y += 0.75 * Math.sin(f * Math.PI); loose.scale.copy(L.size).lerp(z, f); loose.quaternion.copy(L.turn).slerp(q, f).premultiply(tmpQ.setFromAxisAngle(V(0, 0, 1), f * TAU));
        if (f >= 1) { L.bone = 0; loose.visible = false; walker.lack(false); if (L.grow < 0 && L.act >= 0) walker.wear(false, true); }
      }
      if (!L.on) caesar.bone.visible = L.bone === 1;
      L.ring += dt; ring.visible = L.ring < 0.45; if (ring.visible) { const p = walker.root.localToWorld(walker.staff.position.clone()), f = L.ring / 0.45; ring.position.set(p.x, p.y + 0.04, p.z); ring.scale.set(0.1 + f * 0.75, Math.max(0.05, 1 - f), 0.1 + f * 0.75); }
    }
    function skipAct() {
      const S = walker.S; L.act = -1; L.hits = 0; S.cap = 0; S.quiet = false; Object.assign(S.act, { pitch: 0, turn: 0, jaw: 0, palm: 0, tap: 0, hop: 0 }); if (L.grow < 0) L.grow = 0; L.rate = 2.4;
    }
    walker.wear(true, false);

    /* ==== the key block: outlines, sky and paper ============================= */
    const target = new T.WebGLMultipleRenderTargets(4, 4, 2, { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, samples: coarse ? 0 : 4 });
    target.texture[1].minFilter = target.texture[1].magFilter = T.NearestFilter;
    const post = new T.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { tC: { value: target.texture[0] }, tI: { value: target.texture[1] }, uRes: { value: new T.Vector2() }, uPx: { value: 1 }, uTop: { value: day.top }, uLow: { value: day.low }, uHor: { value: 0.5 }, uNight: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D tC, tI; uniform vec2 uRes; uniform float uPx, uHor, uNight; uniform vec3 uTop, uLow;` + NOISE_GLSL + `
        vec3 sky(vec2 uv){
          float h = clamp((uv.y - uHor) / (1.02 - uHor), 0., 1.);
          vec3 c = mix(uLow, uTop, pow(h, .8));
          float y = uv.y * uRes.y / uPx + 1.6*wcNoise(vec2(uv.x*7., uv.y*22.)) + .8*wcNoise(vec2(uv.x*40., 3.));
          float t = abs(fract(y / 7.) - .5) * 2., th = .34 * smoothstep(.12, 1., h) * (.45 + .8*wcNoise(vec2(uv.x*5. , floor(y/7.)*.7)));
          float l = 1. - smoothstep(th - .16, th + .16, t);
          return mix(c, mix(c*.45, c*1.7, uNight), l * .55 * smoothstep(.1,.3,h));
        }
        void main(){
          vec2 px = 1. / uRes, q = vUv * uRes / uPx;
          vec2 wob = (vec2(wcNoise(q*.045), wcNoise(q*.045 + 40.)) - .5) * 1.5 * uPx * px;       // a hand-held knife
          vec2 uv = vUv + wob;
          vec4 c = texture2D(tI, uv);
          if (c.w > 200.) discard;                             // the portal's window: the other place is already printed there
          float dist = c.w < .5 ? 400. : c.z;
          float w = uPx * mix(1.25, .7, smoothstep(9., 60., dist)) * (.75 + .6*wcNoise(q*.03 + 9.));
          float eD = 0., eN = 0., eI = 0., blade = c.w;
          for (int k = 0; k < 4; k++) {
            vec2 o = k == 0 ? vec2(1,0) : k == 1 ? vec2(0,1) : k == 2 ? vec2(.7,.7) : vec2(.7,-.7);
            vec4 a = texture2D(tI, uv + o*w*px), b = texture2D(tI, uv - o*w*px);
            float da = a.w < .5 ? 400. : a.z, db = b.w < .5 ? 400. : b.z;
            eD = max(eD, abs(da + db - 2.*dist) / min(dist, min(da, db)));
            eN = max(eN, length(a.xy - b.xy));
            eI = max(eI, abs(a.w - b.w)); blade = max(blade, max(a.w, b.w));
          }
          if (c.w > 8.5 && eI < 5.5) { eN *= .45; eI *= .3; eD *= .5; }
          float ink = max(smoothstep(.02, .05, eD), max(smoothstep(.55, .95, eN) * (1. - smoothstep(30., 70., dist)), smoothstep(.5, .95, eI) * (1. - smoothstep(40., 90., dist))));
          if (blade > 15. && blade < 100.) ink = 0.;
          vec3 col = c.w < .5 ? sky(vUv) : texture2D(tC, uv + vec2(.7,-.5)*uPx*px).rgb;           // colour printed a hair out of register
          vec4 cc = texture2D(tI, uv + vec2(.7,-.5)*uPx*px); if (c.w >= .5 && cc.w < .5) col = texture2D(tC, uv).rgb;
          vec3 key = mix(vec3(.075,.05,.042), uLow*.42, smoothstep(24., 110., min(dist, 140.))*.7);
          col = mix(col, key, ink * mix(1., .75, smoothstep(30., 100., min(dist,140.))));
          float grain = wcNoise(q*.9) * .6 + wcNoise(q*.21) * .4;
          col *= .955 + .075*grain;
          col += (1. - col) * .035 * step(.8, wcNoise(q*.55 + 77.)) * (1.-uNight*.7);                // paper showing through
          gl_FragColor = vec4(col, 1.);
        }`,
    });
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), post), qs = new T.Scene(), qc = new T.Camera(); quad.frustumCulled = false; qs.add(quad);

    /* ==== camera, size, frame ================================================ */
    let W = 1, H = 1, scale = 1, budget = coarse ? 1.5e6 : 3.2e6, goal = 0, time = 0, panel = 1, slow = 0, seen = 0;
    const cam = { x: 0, pan: null, near: 1, px: 0, py: 0, tx: 0, ty: 0 };
    function resize() {
      W = Math.max(1, canvas.clientWidth); H = Math.max(1, canvas.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2); scale = Math.min(dpr, Math.sqrt(budget / (W * H)));
      renderer.setPixelRatio(scale); renderer.setSize(W, H, false);
      const w = Math.max(2, Math.floor(W * scale)), h = Math.max(2, Math.floor(H * scale)); target.setSize(w, h);
      post.uniforms.uRes.value.set(w, h); post.uniforms.uPx.value = Math.max(0.7, scale * clamp(H / 900, 0.85, 1.7)); uPitch.value = 5.2 * post.uniforms.uPx.value;
      camera.aspect = W / H;
    }
    function track(dt) {
      const S = walker.S, wide = W / H > 1.05, ease = (r) => (dt === 0 ? 1 : 1 - Math.exp(-dt * r));
      if (cam.pan === null) cam.pan = wide ? 0.25 : 0;
      const at = S.x + S.v * S.dir * 0.12, stop = L.px - L.dir * (wide ? 0 : 0.35); cam.x += ((L.on === 'walk' && (at - stop) * L.dir > 0 ? stop : at) - cam.x) * ease(5.5);      // the eye stays by the portal until both are in
      const near = clamp(1 - Math.abs(cam.x - Math.round(cam.x / SPACING) * SPACING) / 3.2, 0, 1);   // step in at each scene
      cam.near += (near - cam.near) * ease(2.2); cam.pan += ((wide ? mix(0.05, 0.25, L.on ? 0 : panel) : 0) - cam.pan) * ease(2.6);
      cam.px += (cam.tx - cam.px) * ease(3); cam.py += (cam.ty - cam.py) * ease(3);
    }
    function aim(zo, yo) {
      const wide = W / H > 1.05;
      const n = smooth(0, 1, cam.near), z = roadZ(cam.x) * 0.6, y = Math.max(0, roadY(cam.x)) * 0.7;
      const dist = (wide ? mix(11.2, 9.5, n) : mix(14, 13.4, n)), yaw = mix(mix(0.3, 0.17, n), 0, L.view) + cam.px * 0.05, look = V(cam.x + mix(wide ? mix(0.9, 1.15, n) : 0.55, 0.7 * L.dir, L.view), y + mix(2.15, 2.05, n) + yo, z - 0.9 * n + zo);
      camera.position.set(look.x + Math.sin(yaw) * dist, look.y + mix(0.95, 0.7, n) - cam.py * 0.35, look.z + Math.cos(yaw) * dist);
      camera.lookAt(look); camera.updateMatrixWorld();
      // slide the picture aside so that the page's text sheet never covers the walker
      camera.setViewOffset(W, H, cam.pan * W * 0.94, wide ? 0 : H * 0.17, W, H);
      sun.position.set(cam.x - 9, 19, 13); sun.target.position.set(cam.x + 1, 0, -3); sun.target.updateMatrixWorld();
      skyG.position.set(camera.position.x, 0, 0);
      const hor = V(camera.position.x - Math.sin(yaw) * 200, 0, camera.position.z - Math.cos(yaw) * 200).project(camera); post.uniforms.uHor.value = hor.y * 0.5 + 0.5;
      setDay(clamp(cam.x / SPACING, 0, 9)); post.uniforms.uNight.value = day.night;
    }
    function animate(t) {
      for (const f of fires) { if (Math.abs(f.x - cam.x) > 22) { f.g.visible = false; continue; } f.g.visible = true; f.g.children.forEach((m) => { const u = m.userData, s = 0.5 + 0.5 * Math.sin(t * u.f + u.p); m.scale.set(0.85 + 0.2 * s, u.h * (0.72 + 0.42 * s), 0.85); m.rotation.z = 0.16 * Math.sin(t * u.f * 0.6 + u.p); }); }
      let best = null, bd = 1e9; for (const f of fires) { const d = Math.abs(f.x - cam.x); if (d < bd) { bd = d; best = f; } }
      if (best) U.uGlow.value.set(best.x, best.y, best.z + 0.5, best.glow * mix(0.55, 1.9, day.night) * (0.93 + 0.07 * Math.sin(t * 9)));
      for (const p of puffs) { const f = (t * 0.11 + p.o) % 1; p.m.position.set(p.x + Math.sin(f * 7 + p.o * 9) * 0.16 + f * f * 1.5, p.y + f * 3.4, p.z); p.m.scale.setScalar(p.s * (0.35 + f * 1.3) * (1 - smooth(0.75, 1, f))); p.m.rotation.y = p.o * 9; }
      for (const m of movers) m(t);
      clouds.forEach((m) => { const u = m.userData, span = 170; m.position.set((((u.x - cam.x * 0.35 + t * 0.35 + 85) % span) + span) % span - 85, u.y, -120); m.scale.setScalar(u.s); m.visible = day.night < 0.75; });
    }
    function draw(over) {
      renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera);
      renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = false; renderer.autoClear = !over; renderer.render(qs, qc); renderer.autoClear = true; renderer.shadowMap.autoUpdate = true;
    }
    const lens = () => ({ z: roadZ(cam.x) * 0.6 - roadZ(L.px), y: Math.max(0, roadY(cam.x)) * 0.7 - roadY(L.px) });   // how the portal sits in the frame
    /* one picture; while a portal stands it is two, from the same eye: the new
       place first, then the old one over it with the window left open */
    const heel = (dt, to) => caesar.step(dt, walker.S, to, L.act >= 0 && L.hits < 2, opt && opt.reduced ? 1.3 : time, L.on ? L.dir : 0);
    function paint() {
      const t = opt && opt.reduced ? 1.3 : time; U.uTime.value = t;
      if (L.on) {
        const S = walker.S, D = caesar.D, home = L.side ? L.shift : 0, here = goal, to = (d) => { S.x += d; D.x += d; cam.x += d; L.px += d; }, past = (x) => (x - L.px) * L.dir;
        to(-home); const a = lens(); to(L.shift); const b = lens(); L.dz = a.z - b.z; L.dy = a.y - b.y;
        const pose = (g) => { walker.step(0, g, time); heel(0, g); };
        // the new place: he is bone here, and Caesar has something in his mouth
        walker.lack(true); walker.wear(false, true); caesar.bone.visible = past(D.x) > -0.75; pose(here - home + L.shift);
        walker.root.visible = past(S.x) > -0.9; caesar.root.visible = past(D.x) > -1.1;
        aim(L.zo + L.dz, L.yo + L.dy); standPortal(L.px); portal.visible = false; animate(t); draw();
        // the old one, flesh, with the hoop standing in it
        to(-L.shift); walker.lack(false); walker.wear(true, false); caesar.bone.visible = false; pose(here - home);
        walker.root.visible = L.wipe < 0; caesar.root.visible = L.wipe < 0;
        aim(L.zo, L.yo); standPortal(L.px); uGate.value.copy(uCut.value); animate(t); if (Math.abs(U.uGlow.value.x - L.px) > 7) U.uGlow.value.set(L.px - L.dir * 0.8, roadY(L.px) + 0.5, roadZ(L.px) + 0.7, 0.7 * L.open); draw(true); uGate.value.set(0, 0, 0, 1);
        to(home); walker.root.visible = caesar.root.visible = true; return;
      }
      aim(L.zo, L.yo); animate(t); draw();
    }
    resize();

    return {
      SPACING, state: walker.S, cam, renderer,
      goTo(x) { if (!L.on) goal = x; },
      leap, get leaping() { return !!L.on; },
      jump(x) { if (L.on) return; goal = x; walker.S.x = x; caesar.put(x); cam.x = x; walker.S.v = 0; },
      setPanel(p) { panel = p; },
      look(x, y) { cam.tx = x; cam.ty = y; },
      resize,
      /* advance and draw; returns true while the walker is busy */
      frame(dt, noDraw) {
        time += dt; leapStep(dt); const busy = walker.step(dt, goal, time), trot = heel(dt, goal); track(dt); if (!noDraw) paint(); return busy || trot || !!L.on || L.act >= 0 || L.grow >= 0 || L.open > 0 || L.view > 0.01;
      },
      /* if frames come slowly, print smaller: fewer pixels, same picture */
      pace(ms) { slow = slow * 0.93 + ms * 0.07; if (++seen > 45 && slow > 25 && budget > 5e5) { budget *= 0.72; seen = 0; resize(); } },
    };
  };
})();
