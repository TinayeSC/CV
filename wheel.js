// ---- THE SCROLL'S ROUNDELS ------------------------------------------------
//  The front page is still: nothing here animates. This only wires the
//  roundels (index.html, .medal) to the chapters (chamber.js, window.Chamber):
//
//    · choosing one: Chamber.open(chapter, its disc) — the disc opens onto
//      the room it is a window into (scenes.js); coming back, the room closes
//      into it again and it stays marked for a moment
//    · data-video on a roundel: once that clip can play it shows over the
//      still (which stays as its poster)
//
//  Without chamber.js each roundel is a plain link to its section.
(function () {
  const wheel = document.getElementById('wheel');
  if (!wheel) return;
  const medals = Array.from(wheel.querySelectorAll('.medal'));
  const phone = matchMedia('(max-width: 640px)');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const chapters = (window.Chamber && Chamber.chapters) || [];

  medals.forEach((el) => {
    if (!window.Chamber || !chapters.some((c) => c.id === el.dataset.ch)) return;
    const disc = el.querySelector('.medal-disc');
    el.addEventListener('click', (e) => {
      e.preventDefault();
      el.classList.add('is-hot');
      Chamber.open(el.dataset.ch, phone.matches ? disc : el, { focus: el });
    });
  });

  addEventListener('chamber:open', (e) => {
    medals.forEach((m) => m.classList.toggle('is-hot', m.dataset.ch === e.detail.id));
  });
  let settle = 0;
  addEventListener('chamber:close', (e) => {
    clearTimeout(settle);
    settle = setTimeout(() => {
      if (window.Chamber && Chamber.current) return;
      medals.forEach((m) => m.classList.remove('is-hot'));
    }, 900);
  });

  // -- video hook -------------------------------------------------------------
  medals.forEach((el) => {
    const src = el.dataset.video;
    if (!src || reduce.matches) return;
    const v = document.createElement('video');
    v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true; v.preload = 'auto';
    v.setAttribute('aria-hidden', 'true');
    v.poster = el.querySelector('img').currentSrc || el.querySelector('img').src;
    v.addEventListener('playing', () => v.classList.add('is-playing'), { once: true });
    v.src = src;
    el.querySelector('.medal-pic').appendChild(v);
    v.play().catch(() => {});
  });
})();
