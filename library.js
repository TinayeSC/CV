// ---- THE LIBRARY -------------------------------------------------------------
//  The Reading chapter's three shelves, built from books-data.js (saved from
//  Goodreads, so no outside script is needed and the covers are the site's own):
//
//    · current     on reading stands: a few large volumes, each with a
//                  vermilion ribbon marking the place
//    · favourites  in a glazed cabinet: dark wood, gilt edges
//    · finished    the stacks: every book read, on long oak shelves
//
//  Every book is a link to its Goodreads review, its cover's alt text is its
//  title, and its title shows on a small paper tag when it's pointed at or
//  focused. The books are drawn as volumes in the round: a spine, the page
//  block's edge, and a lean that straightens when one is taken in hand.
(function () {
  const data = window.BOOKS;
  if (!data) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function book(b, i, size, short) {
    const a = document.createElement('a');
    a.className = 'vol';
    a.href = b.u;
    a.target = '_blank';
    a.rel = 'noopener';
    a.style.setProperty('--i', i);
    //  a little irregularity, as books stand on a real shelf
    const lean = ((i * 37) % 7 - 3) * 0.6;
    a.style.setProperty('--lean', lean.toFixed(1) + 'deg');
    const body = document.createElement('span');
    body.className = 'vol-body';
    if (b.c) {
      const img = document.createElement('img');
      img.src = 'Photos/books/' + b.c + '.webp';
      img.alt = b.t;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.height = size;
      body.appendChild(img);
    } else {
      const plain = document.createElement('span');
      plain.className = 'vol-plain';
      plain.textContent = b.t;
      body.appendChild(plain);
    }
    a.appendChild(body);
    const tag = document.createElement('span');
    tag.className = 'vol-tag';
    tag.setAttribute('aria-hidden', 'true');
    //  the series note in brackets goes; on the reading stands the subtitle
    //  after a colon goes too, so the titles there read alike
    let title = b.t.replace(/\s*\(.*?\)\s*$/, '');
    if (short) title = title.replace(/\s*:.*$/, '');
    tag.textContent = title;
    a.appendChild(tag);
    return a;
  }

  document.querySelectorAll('.lib[data-shelf]').forEach((el) => {
    const list = data[el.dataset.shelf] || [];
    if (!list.length) return;
    const size = el.classList.contains('lib-lectern') ? 240 : el.classList.contains('lib-cabinet') ? 170 : 132;
    const shelf = document.createElement('div');
    shelf.className = 'lib-shelf';
    const short = el.classList.contains('lib-lectern');
    list.forEach((b, i) => shelf.appendChild(book(b, i, size, short)));
    //  a rubric: how many books stand here
    const count = document.createElement('p');
    count.className = 'lib-count';
    const n = list.length;
    count.innerHTML = '<b>' + n + '</b> ' + (n === 1 ? 'book' : 'books');
    el.append(count, shelf);
  });

  //  The volumes are set on their shelves one after another as a shelf comes
  //  into view, inside the chapter's scrolling page.
  if (reduce || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('lib-on');
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('lib-in');
      io.unobserve(e.target);
    });
  }, { threshold: 0.05 });
  //  each row of the stacks arrives on its own; the other shelves at once
  document.querySelectorAll('.lib .vol').forEach((v) => io.observe(v));
  addEventListener('chamber:open', () => {
    //  a reopened chapter sets its books out again
    document.querySelectorAll('section[hidden] .lib .vol.lib-in').forEach((v) => { v.classList.remove('lib-in'); io.observe(v); });
  });
})();
