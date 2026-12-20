// ---- THE SCROLL UNROLLS ----------------------------------------------------
//  While the page loads the scroll lies rolled shut: the foot rod drawn up
//  against the top one, the sheet hidden between them (html.rolled, set in the
//  <head> before anything is painted). Once the page is ready the foot rod
//  rolls down and the sheet is revealed behind it, on one curve, so the paper
//  always ends exactly at the rod.
//
//  "Ready" is the fonts and the roundels' pictures, capped at three seconds so
//  a slow outside widget can never keep the scroll shut. Only transform and
//  clip-path move. Without script, with reduced motion, or when the address
//  opens a chapter directly, the scroll is simply open.
//
//  Loaded right after the scroll's markup (not deferred), so it runs before
//  the parser-blocking Goodreads widgets further down the page.
(function () {
  const root = document.documentElement;
  if (!root.classList.contains('rolled')) return;
  const sheet = document.querySelector('.scroll-sheet');
  const foot = document.querySelector('.scroll-rod-foot');
  if (!sheet || !foot || !sheet.animate) { root.classList.remove('rolled'); return; }

  const CAP = 3000, MIN = 450;          // never held longer; never a flicker
  const t0 = performance.now();
  let opened = false;

  //  how far the foot rod travels: from just under the top rod, with the
  //  wound paper between them, down to where it rests when the scroll is open
  const SHUT = 26;                      // the roll's centre, below the top rod's
  function travel() { return sheet.offsetHeight - SHUT; }
  //  The paper wound on the foot rod, as a solid thing: a cylinder of vellum
  //  with its layers showing at both ends as a spiral, and the curl where the
  //  sheet bends round onto it. Its diameter (--roll-d) shrinks as it unwinds and
  //  its surface turns with it (see .roll3d in illuminate.css).
  const roll = document.createElement('span');
  roll.className = 'roll3d';
  roll.setAttribute('aria-hidden', 'true');
  roll.innerHTML = '<b class="r-curl"></b><b class="r-body"></b><b class="r-cap r-l"><i></i></b><b class="r-cap r-r"><i></i></b>';
  foot.appendChild(roll);
  root.classList.add('roll3d-on');
  const D0 = 78, D1 = 22;               // the roll's diameter, shut and spent
  roll.style.setProperty('--roll-d', D0 + 'px');

  function rollUp() {
    foot.style.transform = 'translateY(' + (-travel()) + 'px)';
    sheet.style.clipPath = 'inset(0px 0px ' + travel() + 'px 0px)';
    root.classList.add('rolled-ready');
  }
  rollUp();
  addEventListener('resize', () => { if (!opened) rollUp(); });

  const pictures = Array.from(document.querySelectorAll('.scroll img')).map((img) =>
    img.decode ? img.decode().catch(() => {}) : Promise.resolve());
  const fonts = document.fonts && document.fonts.ready ? document.fonts.ready.catch(() => {}) : Promise.resolve();
  const cap = new Promise((res) => setTimeout(res, CAP));

  Promise.race([Promise.all([fonts].concat(pictures)), cap]).then(() => {
    const wait = Math.max(0, MIN - (performance.now() - t0));
    setTimeout(unroll, wait);
  });

  function unroll() {
    if (opened) return;
    opened = true;
    const h = travel();
    //  The part you can see unrolls in about a second and a third; the rest
    //  runs on below the fold at the same pace, decelerating to rest.
    const visible = Math.min(h, innerHeight);
    const duration = Math.round(1350 * Math.pow(h / visible, 0.35));
    //  a gentle start, as a rod is drawn, then a long settle to rest
    const ease = 'cubic-bezier(.55, .05, .2, 1)';
    root.classList.add('unrolling');
    const a = foot.animate(
      [{ transform: 'translateY(' + (-h) + 'px)' }, { transform: 'translateY(0px)' }],
      { duration, easing: ease, fill: 'forwards' });
    sheet.animate(
      [{ clipPath: 'inset(0px 0px ' + h + 'px 0px)' }, { clipPath: 'inset(0px 0px 0px 0px)' }],
      { duration, easing: ease, fill: 'forwards' });
    //  the roll on the foot rod thins as the paper comes off it
    //  the roll slims as the paper comes off it, and turns as it goes: its
    //  face travels the length of paper paid out; its ends turn through the
    //  same arc
    const slim = 'cubic-bezier(.3, .2, .3, 1)';
    roll.animate([{ '--roll-d': D0 + 'px' }, { '--roll-d': D1 + 'px' }], { duration, easing: slim, fill: 'forwards' });
    roll.querySelector('.r-body').animate(
      [{ backgroundPosition: '0 0, 0 0' }, { backgroundPosition: '0 ' + h + 'px, 0 0' }],
      { duration, easing: ease, fill: 'forwards' });
    const turns = h / (Math.PI * (D0 + D1) / 2);
    roll.querySelectorAll('.r-cap i').forEach((c) => c.animate(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(' + (turns * 360).toFixed(0) + 'deg)' }],
      { duration, easing: ease, fill: 'forwards' }));
    //  the whole scroll is laid down flat as it opens: tipped away at first,
    //  settling to face the reader
    const scroll = sheet.closest('.scroll');
    if (scroll) scroll.animate(
      [{ transform: 'perspective(1600px) rotateX(16deg) translateY(-10px)' }, { transform: 'perspective(1600px) rotateX(0deg)' }],
      { duration: duration + 250, easing: 'cubic-bezier(.3, .1, .2, 1)' });
    roll.animate([{ opacity: 1 }, { opacity: 1, offset: .92 }, { opacity: 0 }], { duration, fill: 'forwards' });
    a.finished.then(done, done);
  }
  function done() {
    sheet.getAnimations().forEach((x) => x.cancel());
    foot.getAnimations({ subtree: true }).forEach((x) => x.cancel());
    foot.style.transform = '';
    sheet.style.clipPath = '';
    root.classList.remove('rolled', 'rolled-ready', 'unrolling', 'roll3d-on');
    roll.remove();
  }
})();
