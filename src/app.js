// Student Guide: progressive enhancement. Everything still reads fine without this script.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const CHEVRON =
    '<svg class="chev" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6"/></svg>';

  // ── collapsible cards (the accessible "accordion" pattern) ─────────────────
  const cards = $$('.card');
  cards.forEach((card, i) => {
    const title = $(':scope > .card-title', card);
    const body = $(':scope > .card-body', card);
    if (!title || !body) return;
    body.id ||= `card-body-${i}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'card-toggle';
    btn.setAttribute('aria-expanded', 'true');
    btn.setAttribute('aria-controls', body.id);
    btn.innerHTML = `<span>${title.innerHTML}</span>${CHEVRON}`;
    title.replaceChildren(btn);
    btn.addEventListener('click', () => setOpen(card, btn.getAttribute('aria-expanded') !== 'true'));
  });

  function setOpen(card, open) {
    const btn = $(':scope > .card-title .card-toggle', card);
    const body = $(':scope > .card-body', card);
    if (!btn || !body) return;
    btn.setAttribute('aria-expanded', String(open));
    body.hidden = !open;
    card.classList.toggle('is-collapsed', !open);
  }
  $('[data-expand-all]')?.addEventListener('click', () => cards.forEach((c) => setOpen(c, true)));
  $('[data-collapse-all]')?.addEventListener('click', () => cards.forEach((c) => setOpen(c, false)));

  // ── following a link or the URL hash opens the card it points into ───────
  // Opens the card that contains the target. Returns the target if a closed card had to be opened.
  function reveal(hash) {
    if (!hash || hash.length < 2) return null;
    let id = hash.slice(1);
    try { id = decodeURIComponent(id); } catch { /* keep the raw id */ }
    const target = document.getElementById(id);
    const card = target?.closest('.card');
    if (!card || !card.classList.contains('is-collapsed')) return null;
    setOpen(card, true);
    return target;
  }
  // A click on an in-page link opens the card first, so the browser's own jump can reach it.
  // (Clicking a link whose hash is already in the URL fires no "hashchange", so this can't wait for one.)
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="#"]');
    if (a) reveal(a.getAttribute('href'));
  });
  // Back/forward buttons and typed URLs: the browser can't jump to a hidden card, so do it after opening.
  addEventListener('hashchange', () => {
    const target = reveal(location.hash);
    if (target) requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
  });
  reveal(location.hash)?.scrollIntoView({ block: 'start' });

  // ── table of contents: current section, mobile drawer ──────────────────────
  const toc = $('#toc');
  const toggle = $('.toc-toggle');
  const topbarCurrent = $('.topbar-current');
  const sections = $$('[data-section]');
  const tocItems = new Map($$('.toc-item').map((li) => [li.dataset.toc, li]));
  const subLinks = new Map($$('.toc-sub a').map((a) => [a.dataset.toc, a]));
  const progress = $('.progress-bar');
  const toTop = $('.to-top');
  let ticking = false;

  function setDrawer(open) {
    toc.classList.toggle('is-open', open);
    toggle?.setAttribute('aria-expanded', String(open));
  }
  toggle?.addEventListener('click', () => setDrawer(!toc.classList.contains('is-open')));
  toc.addEventListener('click', (e) => {
    if (e.target.closest('a')) setDrawer(false);
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && toc.classList.contains('is-open')) {
      setDrawer(false);
      toggle?.focus();
    }
  });
  document.addEventListener('click', (e) => {
    if (toc.classList.contains('is-open') && !e.target.closest('#toc, .toc-toggle')) setDrawer(false);
  });

  function update() {
    ticking = false;
    const line = innerHeight * 0.3;

    let current = sections[0];
    for (const s of sections) if (s.getBoundingClientRect().top <= line) current = s;
    let currentCard = null;
    for (const c of $$('.card', current)) if (c.getBoundingClientRect().top <= line) currentCard = c;

    for (const [id, li] of tocItems) {
      const on = id === current.id;
      li.classList.toggle('is-active', on);
      $(':scope > .toc-link', li).toggleAttribute('aria-current', on && !currentCard);
      if (on && !currentCard) $(':scope > .toc-link', li).setAttribute('aria-current', 'true');
    }
    for (const [id, a] of subLinks) {
      const on = currentCard?.id === id;
      a.classList.toggle('is-current', on);
      if (on) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    }
    if (topbarCurrent) topbarCurrent.textContent = $('h2', current)?.textContent ?? '';

    // keep the active item visible inside the (scrollable) sidebar
    const active = $('.toc-item.is-active', toc);
    if (active && toc.scrollHeight > toc.clientHeight && !toc.classList.contains('is-open')) {
      const top = active.offsetTop - toc.offsetTop;
      if (top < toc.scrollTop || top > toc.scrollTop + toc.clientHeight - 120) toc.scrollTop = Math.max(0, top - 60);
    }

    const max = document.documentElement.scrollHeight - innerHeight;
    progress.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    if (toTop) toTop.hidden = scrollY < 900;
  }
  const schedule = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  toTop?.addEventListener('click', () => scrollTo({ top: 0 }));
  update();
})();
