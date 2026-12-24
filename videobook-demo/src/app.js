const $ = s => document.querySelector(s);
const QS = new URLSearchParams(location.search);
const EMBED = QS.has("embed");
const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ─────────────────────────────────────────────────────────────────────────
   Every picture is a cloud of points, each placed at its own depth. That gives
   real parallax from any angle, and a volumetric scan is allowed to have holes
   where nothing was sampled, so occlusion gaps need no inpainting.

   How a frame is built:
     relief()   turns image + depth map into one float texture: cleaned depth,
                surface slope, and a mark on the depth cliffs
     cloudMat   the points: lit by that slope, coloured by the picture, and
                assembled out of the lamp whenever the slide changes
     rays       the beam: each ray ends on a real point and carries its colour
     post       bloom, tone mapping, vignette, dither
   ───────────────────────────────────────────────────────────────────────── */

const renderer = new THREE.WebGLRenderer({antialias:false, powerPreference:"high-performance"});
let pixelRatio = Math.min(devicePixelRatio, 2);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
const canvas = renderer.domElement;

canvas.addEventListener("webglcontextlost", ev => {
  ev.preventDefault();
  $("#boot").classList.remove("gone");
  $("#boot span").textContent = "The graphics context was lost. Reload to continue.";
});

/* A shader this GPU rejects must say so, not leave an empty room. */
renderer.debug.onShaderError = (gl, program, vs, fs) => {
  console.error("Filmbook shader error", gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs));
  hud.textContent = "This browser could not draw the holograms."; hud.classList.add("show");
};

const scene = new THREE.Scene();
/* scene.background, not setClearColor: a clear colour set while no render target
   is bound is stored as sRGB, then written into the composer's linear buffer
   unconverted. That turned #04060b into a mid slate and fogged the whole room. */
scene.background = new THREE.Color(0x020408);

const camera = new THREE.PerspectiveCamera(42, innerWidth/innerHeight, 0.1, 100);
const HOLO_Y = 1.16, HOLO_H = 1.24;              // centre and height of the image
const LAMP = new THREE.Vector3(0, 0.075, 0);

/* values shared by several materials, so one write reaches all of them */
const U = {
  uTime:{value:0}, uHolo:{value:CALM ? 0.25 : 1}, uLit:{value:0}, uForm:{value:0},
  uTint:{value:new THREE.Color(0.3, 0.6, 1.0)},
  uImg:{value:null}, uRelief:{value:null},
  uAspect:{value:1}, uSize:{value:HOLO_H}, uDepthScale:{value:0.42},
  uLo:{value:0}, uHi:{value:1}, uHue:{value:0.5}, uSharp:{value:0.7},
  uTexel:{value:new THREE.Vector2(1/512, 1/512)},
  uNear:{value:0.5}, uGate:{value:0}, uGain:{value:0.4}, uExp:{value:1}, uSide:{value:0},
  uLamp:{value:LAMP}, uCentre:{value:new THREE.Vector3(0, HOLO_Y, 0)},
  uBeam:{value:1}
};

/* GLSL shared by the cloud, its reflection and the beam */
const COMMON = `
  uniform sampler2D uImg, uRelief;
  uniform vec3 uCentre, uLamp;
  uniform vec2 uTexel;
  uniform float uTime, uHolo, uForm, uAspect, uSize, uDepthScale, uLo, uHi, uHue, uSharp, uExp;
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
  // Auto-levels are measured on sRGB values, so luminance goes back to that
  // curve first. Comparing them in linear light crushed every midtone.
  float level(vec3 c){ return clamp((pow(max(luma(c), 1e-5), 0.4545) - uLo) / max(0.05, uHi - uLo), 0.0, 1.0); }
  // Contrast, then this picture's own exposure, so a pale map and a dark oil
  // painting put the same amount of light into the room.
  float tone(float l){ return pow(max(l, 1e-4), 1.7) * uExp; }
  vec3 place(vec2 uv, float d){
    return uCentre + vec3((uv.x - 0.5) * uAspect, uv.y - 0.5, (d - 0.5) * uDepthScale) * uSize;
  }
  // Cold projector light, leaning toward the artwork's own pigment by uHue.
  vec3 emissive(vec3 src, float lum){
    float e = tone(lum);
    vec3 cold = mix(vec3(0.02, 0.20, 0.62), vec3(0.40, 0.80, 1.0), pow(max(lum, 1e-4), 1.6)) * e;
    vec3 own  = min(src / max(luma(src), 0.03), vec3(2.4)) * e * vec3(0.66, 0.90, 1.08);
    return mix(cold, own, uHue);
  }`;

/* ── the room ─────────────────────────────────────────────────────────── */
const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.ShaderMaterial({
  transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
  uniforms:{ uTime:U.uTime, uLit:U.uLit, uTint:U.uTint, uAspect:U.uAspect },
  vertexShader:`varying vec2 vP; void main(){ vP = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader:`
    varying vec2 vP; uniform float uTime, uLit, uAspect; uniform vec3 uTint;
    float line(float x, float w){ float f = fwidth(x);
      return (1.0 - smoothstep(w, w + f*1.5, abs(fract(x - 0.5) - 0.5))) * clamp(w / f * 3.0, 0.0, 1.0); }
    void main(){
      float r = length(vP);
      float spill = exp(-dot(vP / vec2(0.55 + uAspect*0.35, 0.9), vP / vec2(0.55 + uAspect*0.35, 0.9)) * 0.9);
      float g = max(line(vP.x * 2.5, 0.012), line(vP.y * 2.5, 0.012)) * exp(-r * 0.62);
      float ring = line(r * 3.2 - uTime * 0.05, 0.02) * exp(-r * 1.9) * step(0.3, r);
      vec3 c = uTint * (spill * 0.05 + g * 0.05 + ring * 0.14);
      gl_FragColor = vec4(c * (0.18 + 0.82 * uLit), 1.0);
    }`
}));
floor.rotation.x = -Math.PI/2;
scene.add(floor);

/* The emitter: the filmbook itself, lying open. The page shader draws lines of
   script that glow outward from the gutter, where the lamp sits. */
const pageMat = new THREE.ShaderMaterial({
  uniforms:{ uTime:U.uTime, uLit:U.uLit, uTint:U.uTint },
  vertexShader:`varying vec3 vP, vN; void main(){ vP = position; vN = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader:`
    varying vec3 vP, vN; uniform float uTime, uLit; uniform vec3 uTint;
    float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    void main(){
      vec3 c = vec3(0.006, 0.010, 0.017);
      if(vN.y > 0.5){
        vec2 q = vec2(vP.x * 190.0, vP.z * 62.0);
        float row = floor(q.y);
        float ink = step(0.32, hash(vec2(floor(q.x * 0.45), row))) * step(0.42, fract(q.y));
        float block = step(abs(vP.x), 0.118) * step(abs(vP.z), 0.165);
        float sweep = 0.55 + 0.45 * sin(row * 0.7 - uTime * 1.3);
        c += uTint * (0.035 + ink * block * 0.30 * sweep) * (0.15 + uLit);
      } else c += uTint * 0.05 * uLit;
      gl_FragColor = vec4(c, 1.0);
    }`
});
const book = new THREE.Group();
for(const s of [-1, 1]){
  const page = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.02, 0.40), pageMat);
  page.position.set(s * 0.146, 0.045, 0);
  page.rotation.z = s * 0.13;
  book.add(page);
}
scene.add(book);

/* soft round sprite, for the lamp's flare */
const flare = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
  transparent:true, depthWrite:false, depthTest:false, blending:THREE.AdditiveBlending,
  uniforms:{ uLit:U.uLit, uTint:U.uTint, uBeam:U.uBeam },
  vertexShader:`varying vec2 vUv; void main(){ vUv = uv - 0.5;
    vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * vec2(0.95, 0.42);
    gl_Position = projectionMatrix * mv; }`,
  fragmentShader:`varying vec2 vUv; uniform float uLit, uBeam; uniform vec3 uTint;
    void main(){ float r = length(vUv) * 2.0;
      float core = exp(-r * 26.0) * 2.4, halo = pow(max(0.0, 1.0 - r), 3.0) * 0.16;
      gl_FragColor = vec4((mix(uTint, vec3(1.0), 0.6) * core + uTint * halo) * uLit * (0.35 + 0.65*uBeam), 1.0); }`
}));
flare.position.copy(LAMP);
scene.add(flare);

/* ── the hologram ─────────────────────────────────────────────────────── */
const MAX_POINTS = EMBED ? 260000 : 620000;
let count = MAX_POINTS;

/* Points sit on the R2 low-discrepancy sequence, not a grid. A grid beats
   against the pixel raster as moire. R2 also has the property that any prefix
   of it is evenly spread, so a slow machine can simply draw fewer points. */
const cloudGeo = new THREE.BufferGeometry();
{
  const uv = new Float32Array(MAX_POINTS * 2), pos = new Float32Array(MAX_POINTS * 3);
  const a = 0.7548776662466927, b = 0.5698402909980532;
  for(let i = 0; i < MAX_POINTS; i++){ uv[i*2] = (0.5 + a*i) % 1; uv[i*2+1] = (0.5 + b*i) % 1; }
  cloudGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  cloudGeo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

function cloudMaterial(mirror){
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    defines: mirror ? {MIRROR:1} : {},
    uniforms:{ ...U, uCount:{value:1}, uPx:{value:1} },
    vertexShader: COMMON + `
      uniform float uCount, uPx, uSide;
      varying vec2 vUv; varying vec4 vR; varying float vK, vLines, vH;
      void main(){
        vUv = uv;
        vec4 rl = texture2D(uRelief, uv);
        vR = rl;
        vec3 p = place(uv, rl.r);

        // Tearing belongs to the volume, so the hologram is unstable and the
        // room is not.
        float band = floor(uv.y * 30.0);
        float slip = hash(vec2(band, floor(uTime * 8.0)));
        p.x += (slip > 0.975 ? (slip - 0.975) * 1.3 : (slip - 0.5) * 0.0035) * uHolo;

        // Assembly: points leave the lamp, spiral up the beam and land from the
        // bottom of the picture to the top.
        float r1 = hash(uv * 311.7), r2 = hash(uv * 173.3 + 4.0);
        float k = clamp(uForm * 2.1 - uv.y * 0.65 - r1 * 0.45, 0.0, 1.0);
        float e = 1.0 - (1.0 - k) * (1.0 - k) * (1.0 - k);
        float away = 1.0 - e;
        float ang = r2 * 6.283 + away * 5.0;
        vec3 path = mix(uLamp, p, e);
        path += vec3(cos(ang), 0.35 * (r1 - 0.5), sin(ang)) * away * e * (0.35 + 0.8 * r2);
        p = path;
        vK = k;

        // Fine shimmer: the volume is never perfectly still.
        p += (vec3(hash(uv*31.0), hash(uv*53.0), hash(uv*71.0)) - 0.5)
             * 0.0022 * uHolo * sin(uTime * 3.0 + r1 * 6.283);
        vH = p.y;
        #ifdef MIRROR
          p.y = -p.y;
        #endif

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        // Size follows the spacing between points, so coverage, and with it
        // brightness, is the same on any screen at any point budget.
        float pxPerUnit = uPx / max(0.15, -mv.z);
        float gap = sqrt(uAspect / uCount) * uSize * pxPerUnit;
        vLines = clamp(uSize * pxPerUnit / 4.5, 60.0, 260.0);
        float size = max(gap * 1.9, 1.5) * mix(1.5, 1.0, e) * (1.0 + 0.3 * uSide);
        #ifdef MIRROR
          size *= 2.6;
        #endif
        // Points on a depth cliff belong to neither surface. Head-on they are
        // invisible; from the side they smear into curtains, so they go.
        if(rl.a * uSide > 0.5 || k <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = size;
      }`,
    fragmentShader: COMMON + `
      uniform float uNear, uGate, uGain, uLit;
      varying vec2 vUv; varying vec4 vR; varying float vK, vLines, vH;
      void main(){
        vec2 c = gl_PointCoord * 2.0 - 1.0;
        float r = dot(c, c);
        if(r > 1.0) discard;
        float soft = (1.0 - r) * (1.0 - r) * 1.35;

        vec3 src = texture2D(uImg, vUv).rgb;
        float lum = level(src);
        #ifndef MIRROR
        float nb = 0.25 * (level(texture2D(uImg, vUv + vec2( uTexel.x, 0.0)).rgb)
                         + level(texture2D(uImg, vUv + vec2(-uTexel.x, 0.0)).rgb)
                         + level(texture2D(uImg, vUv + vec2(0.0,  uTexel.y)).rgb)
                         + level(texture2D(uImg, vUv + vec2(0.0, -uTexel.y)).rgb));
        lum = clamp(lum + (lum - nb) * uSharp, 0.0, 1.0);
        #endif
        // A projector cannot emit black: dark pixels simply are not there.
        if(lum < 0.02) discard;

        // Light the relief. The key light circles slowly, so the surface keeps
        // showing its shape even when nobody is dragging.
        vec3 n = normalize(vec3(-vR.g, -vR.b, 1.0));
        vec3 l = normalize(vec3(sin(uTime * 0.35) * 0.9, 0.55, 0.75));
        float key = max(0.0, dot(n, l));
        float rim = pow(clamp(1.0 - n.z, 0.0, 1.0), 1.6);
        vec3 col = emissive(src, lum) * (0.42 + 0.95 * key);
        col += vec3(0.25, 0.62, 1.0) * rim * (0.05 + 0.45 * lum);
        col *= 0.72 + 0.42 * vR.r;                        // nearer is brighter

        float scan = 0.5 + 0.5 * sin(vUv.y * vLines * 6.2832);
        col *= 1.0 - 0.26 * min(uHolo, 1.6) * scan;
        // Squared by hand. pow() of a negative number is undefined in GLSL: many
        // GPUs return NaN, and the bloom blur spreads one NaN over the picture.
        float sw = (fract(vUv.y - uTime * 0.09) - 0.5) * 34.0;
        float sweep = exp(-sw * sw);
        col += vec3(0.30, 0.65, 1.0) * sweep * 0.30 * min(uHolo, 1.5) * lum;
        col *= 1.0 + (hash(vUv * 517.0 + floor(uTime * 24.0) * 0.17) - 0.5) * 0.22 * uHolo;

        // Everything behind the subject sinks back into the dark.
        col *= mix(1.0, 0.04 + 0.96 * smoothstep(uNear - 0.10, uNear + 0.06, vR.r), uGate);

        // Picture edges dissolve instead of ending on a ruled line.
        vec2 q = min(vUv, 1.0 - vUv);
        col *= smoothstep(0.0, 0.035, min(q.x * uAspect, q.y) + (hash(vUv * 91.0) - 0.5) * 0.012);

        // In flight a point is pure light; it cools into the picture on landing.
        float flying = 1.0 - smoothstep(0.55, 1.0, vK);
        col = mix(col, vec3(0.30, 0.68, 1.0) * (0.05 + tone(lum) * 0.8), flying);
        col += vec3(0.5, 0.8, 1.0) * tone(lum) * smoothstep(0.7, 0.92, vK) * (1.0 - smoothstep(0.92, 1.0, vK)) * 0.9;

        float a = soft * uGain * uLit;
        #ifdef MIRROR
          a *= 0.075 * exp(-max(0.0, vH - 0.45) * 2.1);
        #endif
        gl_FragColor = vec4(clamp(col * a, 0.0, 16.0), 1.0);
      }`
  });
}
const cloudMat = cloudMaterial(false), mirrorMat = cloudMaterial(true);
const cloud = new THREE.Points(cloudGeo, cloudMat);
/* the reflection shares the same buffers but draws only a prefix of them */
const mirrorGeo = new THREE.BufferGeometry();
mirrorGeo.setAttribute("position", cloudGeo.attributes.position);
mirrorGeo.setAttribute("uv", cloudGeo.attributes.uv);
const mirror = new THREE.Points(mirrorGeo, mirrorMat);
cloud.frustumCulled = mirror.frustumCulled = false;
scene.add(mirror, cloud);

function setCount(n){
  count = Math.round(Math.max(70000, Math.min(MAX_POINTS, n)));
  const m = Math.round(count * 0.12);
  cloudGeo.setDrawRange(0, count);   cloudMat.uniforms.uCount.value = count;
  mirrorGeo.setDrawRange(0, m);      mirrorMat.uniforms.uCount.value = m;
}
setCount(MAX_POINTS);

/* ── the beam: every ray lands on a real point and carries its colour ─── */
const RAYS = EMBED ? 700 : 1300;
const rayGeo = new THREE.BufferGeometry();
{
  const uv = new Float32Array(RAYS * 4), pos = new Float32Array(RAYS * 6);
  for(let i = 0; i < RAYS; i++){
    const u = (0.5 + 0.7548776662466927*i) % 1, v = (0.5 + 0.5698402909980532*i) % 1;
    uv.set([u, v, u, v], i*4);
    pos[i*6+3] = 1;                                // x marks the far end
  }
  rayGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  rayGeo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
const rays = new THREE.LineSegments(rayGeo, new THREE.ShaderMaterial({
  transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
  uniforms:{ ...U },
  vertexShader: COMMON + `
    uniform float uBeam, uLit, uNear, uGate;
    varying vec3 vC; varying float vT;
    void main(){
      vec4 rl = texture2D(uRelief, uv);
      vec3 src = texture2D(uImg, uv).rgb;
      float lum = level(src);
      vT = position.x;
      vec3 p = mix(uLamp, place(uv, rl.r), position.x);
      float on = 0.35 + 0.65 * hash(uv * 77.0 + floor(uTime * 7.0) * 0.31 * min(uHolo, 1.0));
      on *= mix(1.0, smoothstep(uNear - 0.1, uNear + 0.06, rl.r), uGate);
      on *= 0.35 + 0.65 * smoothstep(0.1, 0.9, uForm);
      vC = (emissive(src, lum) + vec3(0.02, 0.05, 0.10)) * on * uBeam * uLit;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader:`varying vec3 vC; varying float vT;
    void main(){ gl_FragColor = vec4(vC * 0.034 * pow(clamp(1.0 - vT, 0.0, 1.0), 1.5) * smoothstep(0.0, 0.10, vT), 1.0); }`
}));
rays.frustumCulled = false;
scene.add(rays);

/* dust, lit only where it drifts through the beam */
const MOTES = 420, moteGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(MOTES * 3);
  for(let i = 0; i < MOTES; i++) pos.set([(Math.random()-0.5)*2.4, Math.random()*2.1, (Math.random()-0.5)*1.5], i*3);
  moteGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
}
const motes = new THREE.Points(moteGeo, new THREE.ShaderMaterial({
  transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
  uniforms:{ uTime:U.uTime, uLit:U.uLit, uTint:U.uTint, uAspect:U.uAspect, uPx:cloudMat.uniforms.uPx, uBeam:U.uBeam },
  vertexShader:`uniform float uTime, uAspect, uPx; varying float vA;
    void main(){
      vec3 p = position; float s = position.x * 41.0 + position.z * 17.0;
      p.y = mod(p.y + uTime * (0.012 + 0.010 * fract(s)), 2.1);
      p.x += sin(uTime * 0.21 + s) * 0.07; p.z += cos(uTime * 0.17 + s) * 0.07;
      float w = clamp(p.y / 1.2, 0.0, 1.0);
      vec2 q = vec2(p.x / (0.05 + w * 0.62 * uAspect), p.z / (0.05 + w * 0.32));
      vA = exp(-dot(q, q)) * (1.0 - smoothstep(1.5, 2.1, p.y)) * (0.45 + 0.55 * sin(uTime * 0.8 + s * 3.0));
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = max(1.6, 0.0052 * uPx / max(0.2, -mv.z));
    }`,
  fragmentShader:`uniform float uLit, uBeam; uniform vec3 uTint; varying float vA;
    void main(){ float r = length(gl_PointCoord - 0.5) * 2.0;
      gl_FragColor = vec4(mix(uTint, vec3(1.0), 0.4) * max(0.0, vA) * max(0.0, 1.0 - r) * uLit * uBeam * 0.75, 1.0); }`
}));
motes.frustumCulled = false;
scene.add(motes);

/* ── post ─────────────────────────────────────────────────────────────── */
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const BLOOM = 0.20;
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), BLOOM, 0.6, 0.30);
composer.addPass(bloom);
composer.addPass(new OutputPass());
/* Runs after tone mapping: a trace of lens fringing, the vignette, and one bit
   of dither, because near-black gradients otherwise show 8-bit contour rings. */
const lens = new ShaderPass({
  uniforms:{ tDiffuse:{value:null}, uTime:{value:0} },
  vertexShader:`varying vec2 vUv; void main(){ vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader:`uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
    void main(){
      vec2 d = vUv - 0.5;
      vec2 o = d * dot(d, d) * 0.006;
      vec3 c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
      c *= 1.0 - smoothstep(0.30, 1.05, length(d) * 1.2);
      float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
      gl_FragColor = vec4(c + (g - 0.5) / 255.0, 1.0);
    }`
});
composer.addPass(lens);

/* ── image analysis ───────────────────────────────────────────────────── */
function pixels(img, w, h){
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d", {willReadFrequently:true});
  x.drawImage(img, 0, 0, w, h);
  return x.getImageData(0, 0, w, h).data;
}
function blur(src, w, h, r){                      // separable box blur, edges clamped
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length), n = 2*r + 1;
  for(let y = 0; y < h; y++){
    let s = 0; const o = y*w;
    for(let i = -r; i <= r; i++) s += src[o + Math.min(w-1, Math.max(0, i))];
    for(let x = 0; x < w; x++){ tmp[o+x] = s/n;
      s += src[o + Math.min(w-1, x+r+1)] - src[o + Math.max(0, x-r)]; }
  }
  for(let x = 0; x < w; x++){
    let s = 0;
    for(let i = -r; i <= r; i++) s += tmp[Math.min(h-1, Math.max(0, i))*w + x];
    for(let y = 0; y < h; y++){ out[y*w+x] = s/n;
      s += tmp[Math.min(h-1, y+r+1)*w + x] - tmp[Math.max(0, y-r)*w + x]; }
  }
  return out;
}
function percentile(hist, total, p){
  let acc = 0; for(let i = 0; i < 256; i++){ acc += hist[i]; if(acc >= total*p) return i/255; } return 1;
}
/* Otsu's threshold on the depth histogram, and how cleanly it splits in two:
   a photographed object against a backdrop scores high, a flat scan low. */
function otsu(hist, total){
  let sum = 0; for(let i = 0; i < 256; i++) sum += i*hist[i];
  const mean = sum/total; let varT = 0;
  for(let i = 0; i < 256; i++) varT += hist[i]*(i-mean)*(i-mean);
  varT /= total;
  let sumB = 0, wB = 0, best = 0, thr = 128;
  for(let i = 0; i < 256; i++){
    wB += hist[i]; if(!wB) continue;
    const wF = total - wB; if(!wF) break;
    sumB += i*hist[i];
    const between = wB*wF*Math.pow(sumB/wB - (sum-sumB)/wF, 2);
    if(between > best){ best = between; thr = i; }
  }
  return {thr:thr/255, sep: varT > 0 ? best/(total*total)/varT : 0};
}

const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x-a)/(b-a))); return t*t*(3-2*t); };

function relief(img, dep){
  const s = Math.min(1, 720 / Math.max(img.width, img.height));
  const w = Math.max(2, Math.round(img.width*s)), h = Math.max(2, Math.round(img.height*s)), N = w*h;
  const px = pixels(img, w, h), dp = dep ? pixels(dep, w, h) : null;

  let lum = new Float32Array(N), d = new Float32Array(N);
  const lh = new Uint32Array(256), dh = new Uint32Array(256);
  let R = 0, G = 0, B = 0;
  for(let i = 0; i < N; i++){
    const r = px[i*4], g = px[i*4+1], b = px[i*4+2];
    const L = r*0.2126 + g*0.7152 + b*0.0722;
    lum[i] = L/255; lh[L|0]++;
    R += r*L; G += g*L; B += b*L;
    d[i] = dp ? dp[i*4]/255 : 0.5; dh[(d[i]*255)|0]++;
  }
  const lo = percentile(lh, N, 0.02), hi = Math.max(lo + 0.05, percentile(lh, N, 0.98));

  // Stretch depth between its own percentiles. A single stray object, like the
  // rope in front of the Persepolis stair, otherwise claims the whole range and
  // leaves the relief flat. The floor of 0.22 stops a flat map becoming noise.
  let a = percentile(dh, N, 0.015), z = percentile(dh, N, 0.985);
  const o = otsu(dh, N), subject = o.sep > 0.85;
  // Meter the light on the subject alone when there is one: a marble head on a
  // dark wall averages out as a dark picture and would be overexposed.
  let sum = 0, n = 1;
  for(let i = 0; i < N; i++) if(!subject || d[i] > o.thr){ n++;
    sum += Math.min(1, Math.max(0, (lum[i]-lo)/(hi-lo))) ** 1.7; }
  const exposure = Math.min(1.5, Math.max(0.5, 0.27 / (sum/n)));
  if(z - a < 0.22){ const m = (a+z)/2; a = m - 0.11; z = m + 0.11; }
  for(let i = 0; i < N; i++) d[i] = Math.min(1.06, Math.max(-0.06, (d[i]-a)/(z-a)));
  d = blur(d, w, h, 1);

  // Cliffs are measured on the depth alone, before surface detail is added.
  const cliff = new Float32Array(N), step = Math.max(1, Math.max(w, h) / 440);   // same cliff at any resolution
  for(let y = 1; y < h-1; y++) for(let x = 1; x < w-1; x++){ const i = y*w+x;
    cliff[i] = smooth(Math.hypot(d[i+1]-d[i-1], d[i+w]-d[i-w]) * step, 0.07, 0.16); }

  // The depth model sees the big forms and misses the carving, so chisel marks
  // and brushwork come from the picture's own fine contrast.
  const r1 = Math.max(2, Math.round(Math.max(w, h)/130));
  lum = blur(lum, w, h, 1);
  const base = blur(blur(lum, w, h, r1), w, h, r1);
  const amt = 0.20 + 0.16 * (1 - smooth(o.sep, 0.5, 0.8));
  for(let i = 0; i < N; i++)
    d[i] += Math.max(-0.05, Math.min(0.05, (lum[i]-base[i]) / (hi-lo) * amt));

  const slope = Math.max(w, h) * 0.055, half = THREE.DataUtils.toHalfFloat;
  const data = new Uint16Array(N*4);
  for(let y = 0; y < h; y++) for(let x = 0; x < w; x++){
    const i = y*w+x, j = ((h-1-y)*w + x)*4;        // v runs upward in the texture
    const gx = d[y*w+Math.min(w-1,x+1)] - d[y*w+Math.max(0,x-1)];
    const gy = d[Math.max(0,y-1)*w+x] - d[Math.min(h-1,y+1)*w+x];
    data[j] = half(d[i]);
    data[j+1] = half(Math.max(-2.5, Math.min(2.5, gx*slope)));
    data[j+2] = half(Math.max(-2.5, Math.min(2.5, gy*slope)));
    data[j+3] = half(cliff[i]);
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;

  // The room takes a little of the picture's average colour.
  const m = Math.max(R, G, B, 1);
  const tint = new THREE.Color(R/m, G/m, B/m).lerp(new THREE.Color(0.22, 0.58, 1.0), 0.62);
  return {tex:t, lo, hi, exposure, near:(o.thr-a)/(z-a), sep:o.sep, tint};
}

function loadImage(url){
  return new Promise(res => { const i = new Image();
    i.onload = () => res(i); i.onerror = () => res(null); i.src = __ASSET[url] || url; });
}

/* A scene with no artwork projects its own words instead of a blank. */
function wordSlide(e){
  const w = 1280, h = 720, pic = document.createElement("canvas"), dep = document.createElement("canvas");
  pic.width = dep.width = w; pic.height = dep.height = h;
  const p = pic.getContext("2d"), q = dep.getContext("2d");
  const words = (e.anchor || titleOf(e)).replace(/^\[[\d:]+\]\s*/, "").split(" ");
  p.font = "92px 'Iowan Old Style',Palatino,Georgia,serif";
  const lines = [""];
  for(const t of words){ const l = lines.at(-1), n = l ? l + " " + t : t;
    if(p.measureText(n).width > w - 170 && l) lines.push(t); else lines[lines.length-1] = n; }
  for(const [c, bg, fg] of [[p, "#000", "#f2ead8"], [q, "#808080", "#808080"]]){
    c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg;
    c.font = p.font; c.textAlign = "center"; c.textBaseline = "middle";
    lines.forEach((l, i) => c.fillText(l, w/2, h/2 + (i - (lines.length-1)/2) * 116));
  }
  return [pic, dep];
}

/* ── the slide-change click: a recorded Carousel projector ────────────── */
let actx = null, muted = false, clickVol = 0.5, clickBuf = null, clickLoading = null;
function audioCtx(){
  if(!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  if(actx.state === "suspended") actx.resume();
  return actx;
}
function loadClick(){
  if(clickBuf || clickLoading) return clickLoading;
  // decoded by hand: fetch() of a data: URI is blocked by some hosts' policies
  const bin = atob(__CLICK_URI.split(",")[1]), bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  clickLoading = audioCtx().decodeAudioData(bytes.buffer).then(b => clickBuf = b).catch(() => null);
  return clickLoading;
}
function click(){
  if(muted || clickVol <= 0 || !actx) return;      // no context before a gesture
  try{
    if(!clickBuf){ loadClick().then(b => { if(b) click(); }); return; }
    const src = actx.createBufferSource(), g = actx.createGain();
    src.buffer = clickBuf;
    src.playbackRate.value = 0.97 + Math.random() * 0.06;   // never quite the same twice
    g.gain.value = clickVol * (0.9 + Math.random() * 0.2);
    src.connect(g).connect(actx.destination);
    src.start();
  }catch(e){ /* no audio device */ }
}

/* ── scenes ───────────────────────────────────────────────────────────── */
const audio = $("#audio"), track = $("#track"), fill = $("#fill"), cap = $("#cap");
const DATA = __ELEMENTS;
let idx = 0, dur = 0, follow = true, lastManual = 0;
const anchorOf = e => (e.mentions && e.mentions[0] != null) ? e.mentions[0] : e.t0;
const titleOf  = e => e.surface || e.query || e.name || "";
const fmt = t => isFinite(t) ? Math.floor(t/60) + ":" + String(Math.floor(t%60)).padStart(2,"0") : "0:00";
const wait = ms => new Promise(r => setTimeout(r, ms));

let formT = 0, token = 0, painted = false, autoGate = 0, live = [];
const SHUTTER_MS = 620;                            // the gap between the click's two impacts

function caption(e){
  /* What the picture actually is, as catalogued, not what was hoped for. */
  const pv = e.prov || {}, sr = e.source || {};
  $(".c-title").textContent = titleOf(e);
  $(".c-scene").textContent = e.scene || e.depict || "";
  const prov = $(".c-prov"); prov.replaceChildren();
  const desc = pv.ImageDescription && pv.ImageDescription !== pv.ObjectName
             ? pv.ImageDescription : (pv.ObjectName || sr.page || "").replace(/\.(jpe?g|png)$/i, "");
  prov.style.display = desc ? "" : "none";
  if(desc){
    const d = document.createElement("div"); d.className = "desc"; d.textContent = desc; prov.append(d);
    const who = pv.Artist && !/^user:/i.test(pv.Artist) ? pv.Artist.replace(/^(.+) \1$/, "$1") : "";
    const c = document.createElement("span"); c.className = "cred";
    c.textContent = [who, pv.LicenseShortName || (sr.license ? "CC " + sr.license.toUpperCase() : "")].filter(Boolean).join(", ");
    if(sr.url){ const a = document.createElement("a"); a.href = sr.url; a.target = "_blank"; a.rel = "noopener";
      a.textContent = "source"; c.append(c.textContent ? ", " : "", a); }
    prov.append(c);
  }
  $("#count").textContent = (idx+1) + " of " + DATA.length;
}

async function show(i){
  const prev = idx, mine = ++token;
  idx = (i % DATA.length + DATA.length) % DATA.length;
  if(painted && idx === prev && formT === 1) return;
  const change = painted, start = performance.now();
  painted = true;
  if(change) click();
  formT = 0;                                       // the picture falls back into the lamp
  cap.classList.add("swap");
  document.querySelectorAll(".tick").forEach((t,k) => t.classList.toggle("on", k === idx));

  const e = DATA[idx];
  let img = null, dep = null;
  if(e.image) [img, dep] = await Promise.all([loadImage(e.image), e.depth ? loadImage(e.depth) : null]);
  if(mine !== token) return;                       // a newer scene has taken over
  if(!img) [img, dep] = wordSlide(e);
  const rl = relief(img, dep);

  const held = change ? SHUTTER_MS - (performance.now() - start) : 0;
  if(held > 0) await wait(held);                   // hold the dark, however fast it loaded
  if(mine !== token){ rl.tex.dispose(); return; }

  const pic = new THREE.Texture(img);
  pic.colorSpace = THREE.SRGBColorSpace; pic.minFilter = pic.magFilter = THREE.LinearFilter;
  pic.generateMipmaps = false; pic.needsUpdate = true;
  /* three.js does not free a texture when a uniform stops pointing at it, and
     leaking a few per slide eventually loses the GPU context for good. */
  live.forEach(t => t.dispose());
  live = [pic, rl.tex];

  U.uImg.value = pic; U.uRelief.value = rl.tex;
  U.uAspect.value = img.width / img.height;
  U.uTexel.value.set(1/img.width, 1/img.height);
  U.uExp.value = rl.exposure; U.uLo.value = rl.lo; U.uHi.value = rl.hi;
  U.uNear.value = rl.near;
  autoGate = smooth(rl.sep, 0.80, 0.90);
  U.uGate.value = isolate === null ? autoGate : isolate;
  tintT.copy(rl.tint);
  fit();
  U.uForm.value = 0;
  caption(e); cap.classList.remove("swap");
  formT = 1;
}

function buildTicks(){
  document.querySelectorAll(".tick").forEach(t => t.remove());
  DATA.forEach((e,i) => {
    const t = document.createElement("div");
    t.className = "tick" + (i === idx ? " on" : "");
    t.style.left = Math.min(100, anchorOf(e)/dur*100) + "%";
    t.title = titleOf(e);
    track.appendChild(t);
  });
}
function sceneAt(t){ let b = 0; DATA.forEach((e,i) => { if(anchorOf(e) <= t) b = i; }); return b; }
function clockText(){
  fill.style.width = (dur ? audio.currentTime/dur*100 : 0) + "%";
  $("#time").textContent = fmt(audio.currentTime) + " / " + fmt(dur);
}
/* Some hosts serve media without byte ranges, and then a seek silently snaps
   back to zero. A blob is always seekable, so fall back to one. On file:// the
   fetch fails, and there the plain element already seeks. */
let blobbed = false;
async function ensureSeekable(){
  if(blobbed || !dur || (audio.seekable.length && audio.seekable.end(audio.seekable.length-1) > dur - 1)) return;
  blobbed = true;
  try{
    const b = await (await fetch(audio.currentSrc)).blob(), t = audio.currentTime, on = !audio.paused;
    audio.src = URL.createObjectURL(b);
    audio.addEventListener("loadedmetadata", () => { audio.currentTime = want ?? t; want = null; if(on) audio.play(); }, {once:true});
  }catch(e){ /* keep the original source */ }
}
let want = null;                                   // a seek asked for before the blob is ready
function seekTo(t){ audio.currentTime = t; if(blobbed && audio.src.startsWith("blob:") === false) want = t; }
/* ── the words, lit as they are read ──────────────────────────────────── */
const said = $("#said"); let lineNo = -1;
function readAlong(t){
  let n = -1;
  for(let i = 0; i < __WORDS.length && __WORDS[i].at[0] <= t + 0.15; i++) n = i;
  if(n >= 0 && t > __WORDS[n].end + 4) n = -1;     // a long silence clears the text
  if(n !== lineNo){
    lineNo = n;
    const body = document.createElement("span");
    if(n >= 0) __WORDS[n].text.split(" ").forEach(w => {
      const s = document.createElement("span"); s.textContent = w; body.append(s, " "); });
    said.replaceChildren(body);
  }
  if(n >= 0){ const at = __WORDS[n].at, el = said.firstChild.children;
    for(let i = 0; i < el.length; i++) el[i].classList.toggle("on", at[i] <= t + 0.1); }
}
const ready = () => { dur = audio.duration; buildTicks(); clockText(); ensureSeekable();
  if(idx && !audio.currentTime) seekTo(anchorOf(DATA[idx]) + 0.05); };
audio.addEventListener("loadedmetadata", ready);
if(audio.readyState > 0) ready();
audio.addEventListener("timeupdate", () => {
  clockText();
  if(!follow){ if(Date.now() - lastManual > 30000) follow = true; else return; }
  const b = sceneAt(audio.currentTime);
  if(b !== idx) show(b);
});
audio.addEventListener("play",  () => document.body.classList.add("playing"));
audio.addEventListener("pause", () => document.body.classList.remove("playing"));
const toggle = () => audio.paused ? audio.play().catch(() => {}) : audio.pause();
$("#play").onclick = toggle;
/* Previous and next move the narration too, so voice and picture stay together. */
function step(n){
  const i = (idx + n + DATA.length) % DATA.length;
  if(dur){ seekTo(anchorOf(DATA[i]) + 0.05); follow = true; }
  else { follow = false; lastManual = Date.now(); }
  show(i);
}
$("#prev").onclick = () => step(-1);
$("#next").onclick = () => step(1);
{
  const seek = ev => { const r = track.getBoundingClientRect(); if(!dur) return;
    seekTo(Math.max(0, Math.min(1, (ev.clientX - r.left)/r.width)) * dur); follow = true; clockText(); };
  track.addEventListener("pointerdown", ev => { track.setPointerCapture(ev.pointerId); seek(ev); });
  track.addEventListener("pointermove", ev => { if(track.hasPointerCapture(ev.pointerId)) seek(ev); });
}

/* ── camera: drag to orbit, scroll or pinch to move, idle drift ───────── */
let yaw = 0.5, pitch = 0.05, dist = 4.4, tYaw = 0, tPitch = 0, zoom = 1, home = 3.15, lookY = 0.92;
function fit(){
  const a = innerWidth/innerHeight, half = Math.tan(21*Math.PI/180);
  // widest of: the usual framing, or whatever keeps a wide picture on screen
  home = Math.min(6.2, Math.max(a < 0.8 ? 3.9 : 3.15, U.uAspect.value * HOLO_H * 1.12 / (2 * half * a) + 0.2));
  lookY = a < 0.8 ? 0.42 : 0.92;                   // on a phone the caption needs the lower half
}
const touches = new Map(); let spread = 0;
canvas.addEventListener("pointerdown", ev => { canvas.setPointerCapture(ev.pointerId);
  touches.set(ev.pointerId, [ev.clientX, ev.clientY]); spread = 0; });
canvas.addEventListener("pointermove", ev => {
  const p = touches.get(ev.pointerId); if(!p) return;
  if(touches.size === 1){
    tYaw = Math.max(-1.05, Math.min(1.05, tYaw - (ev.clientX - p[0]) * 0.005));
    tPitch = Math.max(-0.12, Math.min(0.75, tPitch + (ev.clientY - p[1]) * 0.003));
  }
  touches.set(ev.pointerId, [ev.clientX, ev.clientY]);
  if(touches.size === 2){
    const [m, n] = [...touches.values()], s = Math.hypot(m[0]-n[0], m[1]-n[1]);
    if(spread) zoom = Math.max(0.42, Math.min(1.9, zoom * spread / s));
    spread = s;
  }
});
for(const t of ["pointerup", "pointercancel"]) canvas.addEventListener(t, ev => { touches.delete(ev.pointerId); spread = 0; });
if(!EMBED) canvas.addEventListener("wheel", ev => { ev.preventDefault();
  zoom = Math.max(0.42, Math.min(1.9, zoom * Math.exp(ev.deltaY * 0.0008))); }, {passive:false});

const hud = $("#hud"); let hudT = 0;
function say(m){ hud.textContent = m; hud.classList.add("show");
  clearTimeout(hudT); hudT = setTimeout(() => hud.classList.remove("show"), 1100); }

let isolate = null;                                // null follows each picture's own score
const tune = (u, d, lo, hi, name) => { u.value = Math.max(lo, Math.min(hi, u.value + d)); say(name + " " + u.value.toFixed(2)); };
const vol = d => { clickVol = Math.max(0, Math.min(1, clickVol + d)); say("Click " + Math.round(clickVol*100) + "%"); click(); };
const KEYS = {
  ArrowRight:() => step(1), ArrowLeft:() => step(-1),
  k:() => tune(U.uHolo, 0.15, 0, 3, "Distortion"), l:() => tune(U.uHolo, -0.15, 0, 3, "Distortion"),
  "]":() => tune(U.uDepthScale, 0.05, 0, 1.2, "Depth"), "[":() => tune(U.uDepthScale, -0.05, 0, 1.2, "Depth"),
  "=":() => tune(U.uGain, 0.05, 0.05, 2, "Brightness"), "-":() => tune(U.uGain, -0.05, 0.05, 2, "Brightness"),
  h:() => { const u = U.uHue; u.value = u.value < 0.2 ? 0.5 : u.value < 0.6 ? 1 : 0;
            say("Original colour " + Math.round(u.value*100) + "%"); },
  t:() => say("Narration text " + (document.body.classList.toggle("notext") ? "off" : "on")),
  s:() => { const u = U.uSharp; u.value = u.value > 1.5 ? 0 : u.value + 0.35; say("Sharpen " + u.value.toFixed(2)); },
  g:() => { isolate = U.uGate.value > 0.5 ? 0 : 1; U.uGate.value = isolate; say("Isolate " + (isolate ? "on" : "off")); },
  b:() => { const u = U.uBeam; u.value = u.value === 1 ? 2.2 : u.value > 1 ? 0 : 1;
            say("Beam " + (u.value ? Math.round(u.value*100) + "%" : "off")); },
  r:() => { tYaw = tPitch = 0; zoom = 1; say("View reset"); },
  x:() => { muted = !muted; say("Click " + (muted ? "muted" : "on")); if(!muted) click(); },
  "9":() => vol(-0.1), "0":() => vol(0.1),
  "?":() => $("#help").click(), Escape:() => { $("#keys").hidden = true; $("#help").ariaExpanded = "false"; }
};
addEventListener("keydown", ev => {
  if(ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if(ev.key === " "){ if(ev.target.tagName === "BUTTON") return; ev.preventDefault(); toggle(); return; }
  const f = KEYS[ev.key]; if(f){ if(ev.key.startsWith("Arrow")) ev.preventDefault(); f(); }
});
$("#help").onclick = () => { const k = $("#keys"); k.hidden = !k.hidden; $("#help").ariaExpanded = String(!k.hidden); };

function resize(){
  camera.aspect = innerWidth/innerHeight;
  // Beside a caption the picture moves right to clear it.
  if(innerWidth > 760) camera.setViewOffset(innerWidth, innerHeight, -innerWidth * (EMBED ? 0.05 : 0.09), 0, innerWidth, innerHeight);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(pixelRatio); renderer.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(pixelRatio); composer.setSize(innerWidth, innerHeight);
  cloudMat.uniforms.uPx.value = mirrorMat.uniforms.uPx.value =
    innerHeight * pixelRatio / (2 * Math.tan(21*Math.PI/180));
  fit();
}
addEventListener("resize", resize);

/* ── start ────────────────────────────────────────────────────────────── */
/* Embedded, it runs silently on a timer until someone clicks: autoplay with
   sound is blocked everywhere, and a piece in a page should not sit frozen. */
const DWELL = Math.max(2000, (+QS.get("dwell") || 9) * 1000);
let autoTimer = 0;
$("#boot").onclick = () => {
  $("#boot").classList.add("gone");
  document.body.classList.add("begun");
  clearInterval(autoTimer);                        // narration takes over the pacing
  audioCtx(); loadClick(); click();
  audio.play().catch(() => {});
  $("#play").focus({preventScroll:true});
};
if(EMBED){
  document.body.classList.add("embed");
  $("#boot span").textContent = "Click for narration";
  autoTimer = setInterval(() => show(idx + 1), DWELL);
}

const tintT = new THREE.Color(0.3, 0.6, 1.0);
let last = performance.now(), time = 0, slow = 0, seen = 0;
function frame(now){
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000; last = now;
  const dt = Math.min(0.1, Math.max(0, raw)); time += dt;
  const ease = k => 1 - Math.exp(-dt * k);         // same speed at 60 and 120 Hz

  // Spend fewer points, then fewer pixels, if this machine cannot hold ~35 fps.
  if(!QS.has("full") && raw < 0.5 && formT){
    seen++; if(raw > 0.029) slow++;
    if(seen >= 45){
      if(slow > 30){ if(count > 80000) setCount(count * 0.66);
                     else if(pixelRatio > 1){ pixelRatio = Math.max(1, pixelRatio * 0.75); resize(); } }
      seen = slow = 0;
    }
  }

  const drift = CALM ? 0 : Math.sin(time * 0.23) * 0.16 + Math.sin(time * 0.071) * 0.06;
  yaw   += (tYaw + drift - yaw) * ease(3.2);
  pitch += (tPitch - pitch) * ease(3.2);
  dist  += (home * zoom - dist) * ease(2.6);
  camera.position.set(Math.sin(yaw) * dist * Math.cos(pitch), Math.max(0.12, lookY + 0.2 + Math.sin(pitch) * dist),
                      Math.cos(yaw) * dist * Math.cos(pitch));
  camera.lookAt(0, lookY, 0);

  // Wall-clock time, so a slow machine still finishes on schedule.
  // A shutter closes fast and a lamp warms slowly, so the two ends differ.
  const f = U.uForm;
  f.value = formT ? (CALM ? 1 : Math.min(1, f.value + raw / 1.9)) : Math.max(0, f.value - raw / 0.42);
  U.uLit.value += ((formT ? 1 : 0.12) - U.uLit.value) * ease(formT ? 3.5 : 9);
  const flick = 1 - 0.05 * Math.min(1, U.uHolo.value) * (Math.sin(time*13) * Math.sin(time*7.3) > 0.72 ? 1 : 0);
  U.uTint.value.lerp(tintT, ease(2.5));
  U.uSide.value = smooth(Math.abs(yaw) + Math.max(0, pitch) * 0.7, 0.10, 0.32);
  readAlong(audio.currentTime);
  U.uTime.value = lens.uniforms.uTime.value = time;
  bloom.strength = BLOOM * flick;
  composer.render();
}
resize();
/* #scene-7 opens on the seventh scene */
const linked = () => { const m = /^#scene-(\d+)$/.exec(location.hash); return m ? Math.min(DATA.length, Math.max(1, +m[1])) - 1 : -1; };
addEventListener("hashchange", () => { const i = linked(); if(i >= 0) step(i - idx); });
show(Math.max(0, linked())).then(() => requestAnimationFrame(t => { last = t; frame(t); }));
