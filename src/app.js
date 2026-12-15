// Student Guide: progressive enhancement. Without this script the whole guide is one long, readable page.
//
// With it, the guide becomes a hub of sections with a timeline across the top. You read one section at a
// time (everything in it is open, nothing to click), and a "Comfort" panel adjusts how it looks and moves.
// Everything is saved on this device only (localStorage). Nothing is sent anywhere.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ── saved state (this device only) ─────────────────────────────────────────
  const KEY = 'student-guide:v1';
  let data = {};
  try { data = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { data = {}; }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private mode: still works, just not saved */ } };
  const store = {
    get: (k, d) => (data[k] === undefined ? d : data[k]),
    set(k, v) { data[k] = v; persist(); },
    remove(...keys) { keys.forEach((k) => delete data[k]); persist(); },
  };
  // keys from features that no longer exist
  if (['seen', 'last', 'stage'].some((k) => k in data)) store.remove('seen', 'last', 'stage');

  // ── comfort settings ───────────────────────────────────────────────────────
  const osCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const settings = { theme: 'night', size: 'md', spacing: 'normal', font: 'sans', focus: false, calm: osCalm, ...store.get('settings', {}) };
  delete settings.single;
  const smooth = () => (root.classList.contains('calm') ? 'auto' : 'smooth');

  function applySettings() {
    if (settings.theme !== 'dawn') settings.theme = 'night';
    root.dataset.theme = settings.theme;
    $('meta[name="theme-color"]')?.setAttribute('content', settings.theme === 'dawn' ? '#eef0ee' : '#060b14');
    root.dataset.size = settings.size;
    root.dataset.spacing = settings.spacing;
    root.dataset.font = settings.font;
    root.classList.toggle('calm', !!settings.calm);
    document.body.classList.toggle('focus', !!settings.focus);
  }

  // ── the guide, as data ─────────────────────────────────────────────────────
  const DATA = JSON.parse($('#guide-data')?.textContent || '{"checklist":[]}');
  const cards = $$('.card');
  const cardIds = new Set(cards.map((c) => c.id));
  const secEls = $$('[data-section]');
  const chapters = secEls
    .map((el) => ({
      el,
      id: el.id,
      num: $('.section-num', el)?.textContent.trim() || '',
      title: $('h2', el).textContent.trim(),
      cards: $$(':scope > .card', el),
    }))
    .filter((c) => c.cards.length);
  const chapterOf = (el) => chapters.find((c) => c.el.contains(el));
  const siteTitle = document.title;
  const live = $('#live');
  const announce = (msg) => {
    if (!live) return;
    live.textContent = '';
    requestAnimationFrame(() => { live.textContent = msg; });
  };
  cards.forEach((c) => { c.dataset.title = $(':scope > .card-title', c)?.textContent.trim() || ''; });
  const toolCards = new Set($$('.card-tool').map((c) => c.id));

  // a section counts as finished once you have reached the end of it
  const done = new Set(store.get('done', []).filter((id) => chapters.some((c) => c.id === id)));
  let current = null; // the chapter being shown, or null for the hub

  // ── the timeline at the top: Home, then one step per section ───────────────
  const tl = $('#timeline');
  const CHECK_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const HOME_SVG = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/></svg>';
  if (tl) {
    tl.innerHTML =
      `<li data-tl=""><a class="tl-link" href="#"><span class="tl-node">${HOME_SVG}</span><span class="tl-label">Home</span></a></li>` +
      chapters
        .map(
          (ch) =>
            `<li data-tl="${esc(ch.id)}"><a class="tl-link" href="#${esc(ch.id)}" title="${esc(ch.title)}"><span class="tl-node" aria-hidden="true"></span><span class="tl-label"><span class="sr-only">${ch.num ? `Section ${esc(ch.num)}: ` : ''}</span>${esc(ch.title)}</span><span class="sr-only tl-state"></span></a></li>`,
        )
        .join('');
  }
  function syncTimeline() {
    if (!tl) return;
    for (const li of $$('li', tl)) {
      const ch = chapters.find((c) => c.id === li.dataset.tl);
      const link = $('.tl-link', li);
      const here = ch ? ch === current : current === null;
      li.classList.toggle('is-current', here);
      if (here) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
      if (!ch) continue;
      const finished = done.has(ch.id);
      li.classList.toggle('is-done', finished);
      $('.tl-node', li).innerHTML = finished ? CHECK_SVG : esc(ch.num || '•');
      $('.tl-state', li).textContent = finished ? ', finished' : '';
    }
    // on small screens the timeline scrolls sideways: keep the current step in the middle
    const cur = $('.is-current', tl);
    if (cur && tl.scrollWidth > tl.clientWidth) tl.scrollLeft = cur.offsetLeft - (tl.clientWidth - cur.offsetWidth) / 2;
  }

  // ── reading position ───────────────────────────────────────────────────────
  // Finished: the bottom of a section stayed on screen for a moment.
  const timers = new Map();
  const endObserver = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
        for (const e of entries) {
          const ch = chapters.find((c) => c.el === e.target.parentElement);
          if (!ch) continue;
          clearTimeout(timers.get(ch.id));
          if (e.isIntersecting && !done.has(ch.id)) {
            timers.set(ch.id, setTimeout(() => {
              done.add(ch.id);
              store.set('done', [...done]);
              syncTimeline();
            }, 1200));
          }
        }
      }, { threshold: 0.6 })
    : null;
  // Active: the part under the middle of the screen (focus mode dims the rest).
  const activeObserver = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => entries.forEach((e) => e.target.classList.toggle('is-active', e.isIntersecting)), { rootMargin: '-30% 0px -40% 0px' })
    : null;
  cards.forEach((c) => activeObserver?.observe(c));

  // "Previous / next section" at the foot of every section
  chapters.forEach((ch, ci) => {
    const prev = chapters[ci - 1];
    const next = chapters[ci + 1];
    const nav = document.createElement('nav');
    nav.className = 'section-nav';
    nav.setAttribute('aria-label', 'More sections');
    nav.innerHTML = `${
      prev ? `<a class="snav" href="#${prev.id}"><span>Previous section</span><strong>${esc(prev.title)}</strong></a>` : '<span></span>'
    }${next ? `<a class="snav snav-next" href="#${next.id}"><span>Next section</span><strong>${esc(next.title)}</strong></a>` : '<a class="snav snav-next" href="#"><span>Finished?</span><strong>Back to all sections</strong></a>'}`;
    ch.el.append(nav);
    endObserver?.observe(nav);
  });

  // ── views: the hub, or one section ─────────────────────────────────────────
  function setView(ch) {
    current = ch;
    document.body.dataset.view = ch ? 'section' : 'hub';
    for (const el of secEls) {
      const own = chapters.find((c) => c.el === el);
      el.hidden = own ? own !== ch : !!ch;
    }
    document.title = ch ? `${ch.title}: ${siteTitle}` : siteTitle;
    syncTimeline();
  }

  // ── routing: the URL hash decides what to show (and old links keep working) ─
  function parse(hash) {
    let id = hash.replace(/^#/, '');
    try { id = decodeURIComponent(id); } catch { /* keep the raw id */ }
    if (!id || id === 'hub') return { hub: true };
    const el = document.getElementById(id);
    if (!el) return { hub: true };
    const ch = chapterOf(el);
    if (ch) return { ch, el, inside: el !== ch.el };
    return { hub: true, el: el.closest('[data-section]') ? el : null };
  }

  function route(initial) {
    const r = parse(location.hash);
    if (r.hub) {
      setView(null);
      renderHub();
      if (r.el) r.el.scrollIntoView({ block: 'start', behavior: 'instant' });
      else scrollTo({ top: 0, behavior: 'instant' });
      announce('All sections');
      if (!initial) $('.hub-title')?.focus({ preventScroll: true });
    } else {
      setView(r.ch);
      if (r.inside) r.el.scrollIntoView({ block: 'start', behavior: 'instant' });
      else scrollTo({ top: 0, behavior: 'instant' });
      announce(`${r.ch.num ? `Section ${r.ch.num}: ` : ''}${r.ch.title}`);
      if (!initial && !r.inside) {
        const h = $('h2', r.ch.el);
        h?.setAttribute('tabindex', '-1');
        h?.focus({ preventScroll: true });
      }
    }
  }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  addEventListener('hashchange', () => route(false));

  // ── the hub ────────────────────────────────────────────────────────────────
  const hubEl = $('#hub');
  let checklistOpen = false;
  const firstSentence = (t) => (/^.*?[.!?](?=\s|$)/.exec(t.trim()) || [t.trim()])[0];
  const checks = () => new Set(store.get('checks', []));
  const allItems = () => DATA.checklist.flatMap((g) => g.items);

  function tileHtml(ch) {
    const lead = $('.section-lead p', ch.el)?.textContent;
    const desc = lead ? firstSentence(lead) : ch.cards.filter((c) => !toolCards.has(c.id)).map((c) => c.dataset.title).join(' · ');
    const topics = ch.cards.filter((c) => !toolCards.has(c.id)).length;
    return `<li><a class="tile" href="#${ch.id}">
      <span class="tile-top"><span class="tile-num" aria-hidden="true">${esc(ch.num || '•')}</span><span class="tile-title">${esc(ch.title)}</span></span>
      <span class="tile-desc">${esc(desc)}</span>
      <span class="tile-meta"><span>${topics} ${topics === 1 ? 'topic' : 'topics'}</span>${done.has(ch.id) ? '<span class="tile-done">Finished</span>' : ''}</span>
    </a></li>`;
  }

  function checklistHtml() {
    if (!DATA.checklist.length) return '';
    const on = checks();
    const total = allItems().length;
    return `<details class="checklist" ${checklistOpen ? 'open' : ''}>
      <summary><span>Your checklist</span><span class="checklist-count" data-check-count>${on.size} of ${total} done</span></summary>
      <div class="checklist-body">
        <div class="tile-bar" aria-hidden="true"><span data-check-bar style="width:${total ? Math.round((on.size / total) * 100) : 0}%"></span></div>
        ${DATA.checklist.map((g) => `<fieldset class="check-group"><legend>${esc(g.group)}</legend>
          ${g.items.map((it) => `<div class="check-item"><label><input type="checkbox" data-check="${esc(it.id)}" ${on.has(it.id) ? 'checked' : ''}><span>${esc(it.text)}</span></label>${cardIds.has(it.card) ? `<a class="check-link" href="#${esc(it.card)}">Learn how<span class="sr-only">: ${esc(it.text)}</span></a>` : ''}</div>`).join('')}
        </fieldset>`).join('')}
      </div></details>`;
  }

  function renderHub() {
    if (!hubEl) return;
    hubEl.innerHTML = `<h2 class="hub-title" tabindex="-1">Guide home</h2>
      <section class="hub-block" aria-labelledby="all-h">
        <div class="hub-row"><h2 id="all-h">All sections</h2><p class="hub-count">${done.size} of ${chapters.length} finished</p></div>
        <ul class="tiles">${chapters.map(tileHtml).join('')}</ul>
      </section>
      ${checklistHtml()}`;
    $('.checklist', hubEl)?.addEventListener('toggle', (e) => { checklistOpen = e.target.open; });
  }

  hubEl?.addEventListener('change', (e) => {
    const c = e.target.closest('[data-check]');
    if (!c) return;
    const on = checks();
    if (c.checked) on.add(c.dataset.check); else on.delete(c.dataset.check);
    store.set('checks', [...on]);
    const total = allItems().length;
    $('[data-check-count]', hubEl).textContent = `${on.size} of ${total} done`;
    $('[data-check-bar]', hubEl).style.width = `${total ? Math.round((on.size / total) * 100) : 0}%`;
  });

  // ── comfort panel ──────────────────────────────────────────────────────────
  const panel = $('#comfort');
  const comfortBtn = $('.comfort-btn');
  function syncPanel() {
    for (const r of $$('input[type="radio"]', panel)) r.checked = settings[r.name] === r.value;
    for (const c of $$('input[type="checkbox"]', panel)) c.checked = !!settings[c.name];
  }
  function setPanel(open) {
    panel.hidden = !open;
    comfortBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      syncPanel();
      ($('input:checked', panel) || $('.comfort-close', panel)).focus();
    }
  }
  comfortBtn?.addEventListener('click', () => setPanel(panel.hidden));
  $('.comfort-close', panel)?.addEventListener('click', () => { setPanel(false); comfortBtn.focus(); });
  panel?.addEventListener('change', (e) => {
    const t = e.target;
    settings[t.name] = t.type === 'checkbox' ? t.checked : t.value;
    applySettings();
    store.set('settings', settings);
  });
  const resetBtn = $('[data-reset]', panel);
  let resetTimer;
  resetBtn?.addEventListener('click', () => {
    if (resetBtn.dataset.armed !== 'true') {
      resetBtn.dataset.armed = 'true';
      resetBtn.textContent = 'Click again to confirm';
      resetTimer = setTimeout(() => {
        resetBtn.dataset.armed = 'false';
        if (resetBtn.textContent === 'Click again to confirm') resetBtn.textContent = 'Clear my progress';
      }, 4000);
      return;
    }
    clearTimeout(resetTimer);
    store.remove('done', 'checks');
    done.clear();
    syncTimeline();
    if (!current) renderHub();
    resetBtn.dataset.armed = 'false';
    resetBtn.textContent = 'Progress cleared';
    announce('Your progress was cleared.');
    setTimeout(() => { if (resetBtn.textContent === 'Progress cleared') resetBtn.textContent = 'Clear my progress'; }, 2500);
  });
  document.addEventListener('click', (e) => {
    if (!panel.hidden && !e.target.closest('#comfort, .comfort-btn')) setPanel(false);
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) { setPanel(false); comfortBtn.focus(); }
  });

  // the skip link just moves focus (it must not change the URL, or the back button would get confused)
  $('.skip-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    $('#guide')?.focus();
  });

  // ── reading progress bar (the thin line at the very top) and back to top ───
  const bar = $('.progress-bar');
  const toTop = $('.to-top');
  let ticking = false;
  const onScroll = () => {
    ticking = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    if (bar) bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    if (toTop) toTop.hidden = scrollY < 900;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } });
  toTop?.addEventListener('click', () => scrollTo({ top: 0, behavior: smooth() }));

  // ── the moon in the hero, at tonight's real phase (same maths as the portfolio) ─
  const moon = $('.hero-moon');
  if (moon) {
    const SYNODIC = 29.530588853;
    const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14); // a reference new moon
    const f = ((((Date.now() - NEW_MOON) / 86400000) % SYNODIC) + SYNODIC) % SYNODIC / SYNODIC; // 0 new, 0.5 full
    const waxing = f <= 0.5;
    const p = waxing ? f : 1 - f;
    const rt = 0.5 * Math.abs(Math.cos(2 * Math.PI * p)); // half-width of the shadow line
    const lit = (1 - Math.cos(2 * Math.PI * f)) / 2; // how much of the disc is lit
    const shape = `M0.5 0 A0.5 0.5 0 0 1 0.5 1 A${rt.toFixed(4)} 0.5 0 0 ${p > 0.25 ? 1 : 0} 0.5 0 Z`;
    moon.innerHTML =
      `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs><clipPath id="moon-lit" clipPathUnits="objectBoundingBox"><path d="${shape}"${waxing ? '' : ' transform="translate(1 0) scale(-1 1)"'}/></clipPath></defs></svg>` +
      `<span class="moon-halo" style="opacity:${(0.2 + 0.8 * lit).toFixed(2)}"></span><span class="moon-dark"></span><span class="moon-lit"></span>`;
  }

  // ── go ─────────────────────────────────────────────────────────────────────
  applySettings();
  syncPanel();
  route(true);
  onScroll();

  // shared with tools.js
  window.StudentGuide = { store, esc, $, $$, announce };
})();
