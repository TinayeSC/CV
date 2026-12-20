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
    foot.animate(
      [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }],
      { duration, easing: 'cubic-bezier(.3, .2, .3, 1)', fill: 'forwards', pseudoElement: '::after' });
    a.finished.then(done, done);
  }
  function done() {
    sheet.getAnimations().forEach((x) => x.cancel());
    foot.getAnimations({ subtree: true }).forEach((x) => x.cancel());
    foot.style.transform = '';
    sheet.style.clipPath = '';
    root.classList.remove('rolled', 'rolled-ready', 'unrolling');
  }
})();
