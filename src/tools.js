// The "Try it" cards: an XYZ bullet builder, a STAR story builder and interview flashcards.
// Loaded after app.js and only does anything when app.js has run. Everything you type is saved on this
// device (localStorage) so a closed tab never loses your work, and nothing is ever sent anywhere.
(() => {
  const SG = window.StudentGuide;
  if (!SG) return;
  const { store, esc, $, $$, announce } = SG;

  // ── shared helpers ─────────────────────────────────────────────────────────
  const words = (t) => t.trim().split(/\s+/).filter(Boolean).length;
  const endSentence = (t) => (/[.!?]$/.test(t) ? t : `${t.replace(/[\s,;:]+$/, '')}.`);

  async function copyText(text, statusEl) {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.append(ta);
      ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
    }
    say(statusEl, ok ? 'Copied to your clipboard.' : 'Could not copy. Select the text and copy it yourself.');
  }
  function say(el, msg) {
    el.textContent = msg;
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.textContent = ''; }, 2600);
  }
  /** A button that asks for a second click before doing something destructive. */
  function confirmButton(btn, confirmLabel, action) {
    const label = btn.textContent;
    let timer;
    btn.addEventListener('click', () => {
      if (btn.dataset.armed === 'true') {
        clearTimeout(timer);
        btn.dataset.armed = 'false';
        btn.textContent = label;
        action();
        return;
      }
      btn.dataset.armed = 'true';
      btn.textContent = confirmLabel;
      timer = setTimeout(() => { btn.dataset.armed = 'false'; btn.textContent = label; }, 4000);
    });
  }
  const checkRows = (list, rows) => {
    list.innerHTML = rows
      .map((r) => `<li class="${r.ok ? 'is-ok' : ''}"><span class="check-dot" aria-hidden="true">${r.ok ? '✓' : ''}</span><span>${esc(r.text)}<span class="sr-only">${r.ok ? ' (done)' : ' (not yet)'}</span></span></li>`)
      .join('');
  };

  // ── 1. XYZ bullet builder ──────────────────────────────────────────────────
  const IRREGULAR = new Set(['cut', 'grew', 'built', 'led', 'wrote', 'ran', 'won', 'drove', 'made', 'took', 'taught', 'sped', 'set', 'put', 'rose', 'sold', 'found', 'began', 'brought', 'kept', 'saved', 'shaped']);
  const looksLikeVerb = (w) => /^[a-z]+ed$/i.test(w) || IRREGULAR.has(w.toLowerCase());

  const xyz = $('.card-tool[data-tool="xyz"]');
  if (xyz) {
    const form = $('[data-xyz-form]', xyz);
    const out = $('[data-bullet]', xyz);
    const list = $('[data-checks]', xyz);
    const status = $('[data-status]', xyz);
    const saved = store.get('xyz', {});
    const input = (k) => $(`[name="${k}"]`, form);
    for (const k of ['x', 'y', 'z']) input(k).value = saved[k] || '';

    const read = () => ({ x: input('x').value.trim(), y: input('y').value.trim(), z: input('z').value.trim() });
    const plain = (v) => endSentence([v.x, v.y, v.z].filter(Boolean).join(' '));

    function render() {
      const v = read();
      const any = v.x || v.y || v.z;
      out.classList.toggle('is-empty', !any);
      out.innerHTML = any
        ? ['x', 'y', 'z']
            .map((k) => (v[k] ? `<span class="hl hl-${k}">${esc(v[k].replace(/[\s,;:]+$/, ''))}</span>` : `<span class="pill pill-${k}">[${k.toUpperCase()}]</span>`))
            .join(' ') + '.'
        : 'Your bullet will show up here as you type.';
      const firstWord = v.x.split(/\s+/)[0] || '';
      checkRows(list, [
        { ok: !!(v.x && v.y && v.z), text: 'All three parts are filled in' },
        { ok: !!firstWord && looksLikeVerb(firstWord), text: 'X starts with an action verb, like Cut, Grew, or Launched' },
        { ok: /\d/.test(v.y), text: 'Y has a number (a percentage, time saved, users, or scale)' },
      ]);
    }
    form.addEventListener('input', () => { store.set('xyz', read()); render(); });
    form.addEventListener('submit', (e) => e.preventDefault());
    $('[data-copy]', xyz).addEventListener('click', () => {
      const v = read();
      if (!(v.x || v.y || v.z)) { say(status, 'Write something first.'); return; }
      copyText(plain(v), status);
    });
    confirmButton($('[data-clear]', xyz), 'Click again to clear all three', () => {
      for (const k of ['x', 'y', 'z']) input(k).value = '';
      store.remove('xyz');
      render();
      input('x').focus();
      announce('Cleared.');
    });
    render();
  }

  // ── 2. STAR story builder ──────────────────────────────────────────────────
  const star = $('.card-tool[data-tool="star"]');
  if (star) {
    const SLOTS = 6;
    const form = $('[data-star-form]', star);
    const tabs = $('[data-tabs]', star);
    const story = $('[data-story]', star);
    const meta = $('[data-meta]', star);
    const list = $('[data-checks]', star);
    const status = $('[data-status]', star);
    const blank = () => ({ title: '', s: '', t: '', a: '', r: '' });
    const state = store.get('stars', null) || { active: 0, stories: [] };
    while (state.stories.length < SLOTS) state.stories.push(blank());
    state.active = Math.min(Math.max(0, state.active | 0), SLOTS - 1);
    const field = (k) => $(`[name="${k}"]`, form);
    const started = (s) => !!(s.title || s.s || s.t || s.a || s.r);
    const save = () => store.set('stars', state);

    function renderTabs() {
      tabs.innerHTML = state.stories
        .map((s, i) => {
          const name = s.title ? (s.title.length > 16 ? `${s.title.slice(0, 15)}…` : s.title) : `Story ${i + 1}`;
          return `<button type="button" class="story-tab${started(s) ? ' has-text' : ''}" data-i="${i}" aria-pressed="${i === state.active}">${esc(name)}<span class="sr-only">${started(s) ? ' (started)' : ' (empty)'}</span></button>`;
        })
        .join('');
    }
    function load() {
      const s = state.stories[state.active];
      for (const k of ['title', 's', 't', 'a', 'r']) field(k).value = s[k];
      render();
    }
    function render() {
      const s = state.stories[state.active];
      const parts = ['s', 't', 'a', 'r'].map((k) => s[k].trim()).filter(Boolean);
      const any = parts.length > 0;
      story.classList.toggle('is-empty', !any);
      story.textContent = any ? parts.map(endSentence).join(' ') : 'Your story will show up here as you type.';
      const n = words(parts.join(' '));
      const count = state.stories.filter(started).length;
      meta.textContent = `${any ? `${n} ${n === 1 ? 'word' : 'words'}, about ${Math.max(1, Math.round(n / 2.5))} seconds out loud. ` : ''}${count} of ${SLOTS} stories started.`;
      checkRows(list, [
        { ok: !!(s.s.trim() && s.t.trim() && s.a.trim() && s.r.trim()), text: 'All four parts are filled in' },
        { ok: /\bI\b/.test(s.a), text: 'Action says what you did, using "I" rather than "we"' },
        { ok: /\d/.test(s.r), text: 'Result has a number, if you can' },
      ]);
      renderTabs();
    }
    tabs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      state.active = Number(b.dataset.i);
      save();
      load();
      $(`[data-i="${state.active}"]`, tabs)?.focus();
    });
    form.addEventListener('input', () => {
      const s = state.stories[state.active];
      for (const k of ['title', 's', 't', 'a', 'r']) s[k] = field(k).value;
      save();
      render();
    });
    form.addEventListener('submit', (e) => e.preventDefault());
    $('[data-copy]', star).addEventListener('click', () => {
      const s = state.stories[state.active];
      const parts = ['s', 't', 'a', 'r'].map((k) => s[k].trim()).filter(Boolean);
      if (!parts.length) { say(status, 'Write something first.'); return; }
      copyText(parts.map(endSentence).join(' '), status);
    });
    confirmButton($('[data-clear]', star), 'Click again to clear this story', () => {
      state.stories[state.active] = blank();
      save();
      load();
      field('title').focus();
      announce('This story was cleared.');
    });
    load();
  }

  // ── 3. interview flashcards ────────────────────────────────────────────────
  const practice = $('.card-tool[data-tool="practice"]');
  if (practice) {
    const list = $('[data-practice]', practice);
    const deck = $$('li', list).map((li) => ({
      q: $('.pq', li).textContent,
      a: $('.pa', li).textContent,
      card: li.dataset.card,
    }));
    const titleOf = (id) => document.getElementById(id)?.dataset.title || '';
    let queue = deck.map((_, i) => i);
    let done = 0;
    let shown = false;
    let seconds = 0; // chosen timer length (0 = off)
    let left = 0;
    let tick = null;

    const ui = document.createElement('div');
    ui.className = 'fc';
    ui.innerHTML = `
      <div class="fc-top">
        <p class="fc-count" data-count aria-live="polite"></p>
        <fieldset class="seg-group fc-timer-pick">
          <legend>Timer</legend>
          <div class="seg-row">
            <label class="seg"><input type="radio" name="fc-timer" value="0" checked><span>Off</span></label>
            <label class="seg"><input type="radio" name="fc-timer" value="60"><span>1 min</span></label>
            <label class="seg"><input type="radio" name="fc-timer" value="120"><span>2 min</span></label>
          </div>
        </fieldset>
      </div>
      <div class="fc-card">
        <p class="mono-label" data-label>Question</p>
        <p class="fc-q" data-q></p>
        <div class="fc-clock" data-clock hidden>
          <span class="fc-time" role="timer" data-time></span>
          <button type="button" class="chip-btn" data-start>Start timer</button>
          <span class="tool-status" role="status" data-clock-status></span>
        </div>
        <div class="fc-a" data-a hidden>
          <p class="mono-label">What the guide says</p>
          <p data-a-text></p>
          <a data-a-link href="#"></a>
        </div>
      </div>
      <div class="fc-actions" data-actions></div>`;
    list.hidden = true;
    list.after(ui);

    const q = $('[data-q]', ui);
    const label = $('[data-label]', ui);
    const answer = $('[data-a]', ui);
    const clock = $('[data-clock]', ui);
    const time = $('[data-time]', ui);
    const startBtn = $('[data-start]', ui);
    const clockStatus = $('[data-clock-status]', ui);
    const actions = $('[data-actions]', ui);
    const count = $('[data-count]', ui);
    const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

    function stopTimer() {
      clearInterval(tick);
      tick = null;
    }
    function resetTimer() {
      stopTimer();
      left = seconds;
      time.textContent = seconds ? fmt(seconds) : '';
      startBtn.textContent = 'Start timer';
      clockStatus.textContent = '';
    }
    function runTimer() {
      if (tick) { resetTimer(); return; }
      left = seconds;
      startBtn.textContent = 'Reset timer';
      time.textContent = fmt(left);
      tick = setInterval(() => {
        left -= 1;
        time.textContent = fmt(Math.max(0, left));
        if (left <= 0) {
          stopTimer();
          startBtn.textContent = 'Start timer';
          clockStatus.textContent = "Time's up. Flip the card to compare.";
        }
      }, 1000);
    }
    startBtn.addEventListener('click', runTimer);
    $$('input[name="fc-timer"]', ui).forEach((r) =>
      r.addEventListener('change', () => {
        seconds = Number(r.value);
        clock.hidden = !seconds || !queue.length;
        resetTimer();
      }),
    );

    const btn = (text, cls, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn ${cls}`;
      b.textContent = text;
      b.addEventListener('click', fn);
      return b;
    };
    function shuffle() {
      for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [queue[i], queue[j]] = [queue[j], queue[i]];
      }
      shown = false;
      render();
    }
    function render() {
      stopTimer();
      actions.replaceChildren();
      count.textContent = `${done} of ${deck.length} done`;
      if (!queue.length) {
        label.textContent = 'Deck complete';
        q.textContent = "That's every card. Nice work. Go again whenever you want more practice.";
        answer.hidden = true;
        clock.hidden = true;
        actions.append(btn('Go again', 'btn-primary', () => { queue = deck.map((_, i) => i); done = 0; shown = false; render(); focusQ(); }));
        return;
      }
      const c = deck[queue[0]];
      label.textContent = 'Question';
      q.textContent = c.q;
      answer.hidden = !shown;
      clock.hidden = !seconds;
      resetTimer();
      if (shown) {
        $('[data-a-text]', ui).textContent = c.a;
        const link = $('[data-a-link]', ui);
        link.href = `#${c.card}`;
        link.textContent = `Read the full card: ${titleOf(c.card)}`;
        actions.append(
          btn('Got it', 'btn-primary', () => { queue.shift(); done += 1; shown = false; render(); focusQ(); }),
          btn('Practice again', '', () => { queue.push(queue.shift()); shown = false; render(); focusQ(); }),
        );
      } else {
        actions.append(btn('Show what the guide says', 'btn-primary', () => { shown = true; render(); $('[data-a]', ui).scrollIntoView({ block: 'nearest', behavior: 'auto' }); }));
      }
      if (queue.length > 1) actions.append(btn('Shuffle', '', shuffle));
    }
    const focusQ = () => { q.setAttribute('tabindex', '-1'); q.focus({ preventScroll: true }); };
    render();
  }

  // ── "Common paths within the field": the list becomes a constellation ──────
  // Each item in the list is a star. Hovering it (mouse) or focusing it (keyboard) shows what it is, and a click
  // keeps it open: it then stays on that star until you click a different one. Every word comes from the list in
  // the Markdown, which stays in the page (it is what you get with scripts off, and what prints). A nested list
  // under an item (introduced by "Example projects:") becomes the example projects shown with that star.
  const GRAPH_CARD = 'common-paths-within-the-field';
  // Seven items, seven stars: laid out like the Big Dipper. x and y are percentages of the box;
  // `at` is where the label goes (r, l, t or b) and the edges are the lines between stars.
  const DIPPER = [
    { x: 11, y: 6, at: 'r' }, { x: 21, y: 19, at: 'r' }, { x: 31, y: 32, at: 'r' }, { x: 42, y: 47, at: 'l' },
    { x: 42, y: 81, at: 'l' }, { x: 71, y: 79, at: 'b' }, { x: 66, y: 49, at: 'r' },
  ];
  const DIPPER_EDGES = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]];

  function starGraph() {
    const card = document.getElementById(GRAPH_CARD);
    const list = card && $('.card-body > ul', card);
    const items = list ? $$(':scope > li', list) : [];
    if (items.length < 2 || card.dataset.graph) return;
    card.dataset.graph = 'on';
    const n = items.length;
    let spots;
    let edges;
    if (n === DIPPER.length) {
      spots = DIPPER;
      edges = DIPPER_EDGES;
    } else {
      // any other number of items: a zigzag, so adding or removing an item in the Markdown never breaks the page
      spots = items.map((_, i) => ({ x: i % 2 ? 66 : 24, y: 8 + (84 * i) / (n - 1), at: i % 2 ? 'l' : 'r' }));
      edges = items.slice(1).map((_, i) => [i, i + 1]);
    }
    // how much room a label has before it would leave the box, as a percentage of the box width
    const room = (p) => Math.max(12, p.at === 'l' ? p.x - 2 : p.at === 'r' ? 100 - p.x - 2 : 2 * Math.min(p.x, 100 - p.x) - 4);
    const data = items.map((li) => {
      const copy = li.cloneNode(true);
      const lead = $(':scope > strong', copy);
      const sub = $(':scope > ul', copy);
      const examples = sub ? $$(':scope > li', sub).map((x) => x.innerHTML.trim()) : [];
      sub?.remove();
      const name = (lead ? lead.textContent : copy.textContent.split(/[.:]/)[0]).replace(/[:\s]+$/, '').trim();
      lead?.remove();
      // the Markdown ends the line with "Example projects:" to introduce the nested list; the panel has its own label
      return { name, html: copy.innerHTML.trim().replace(/\s*Example projects:?\s*$/i, ''), examples };
    });

    const root = document.createElement('div');
    root.className = 'gp';
    root.dataset.state = 'idle';
    root.innerHTML = `
      <div class="gp-stage" role="group" aria-label="Common paths, drawn as a constellation. Each star is one path.">
        <svg class="gp-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          ${edges.map(([a, b]) => `<line class="gp-line" data-a="${a}" data-b="${b}" x1="${spots[a].x}" y1="${spots[a].y}" x2="${spots[b].x}" y2="${spots[b].y}"/>`).join('')}
        </svg>
        ${data.map((d, i) => `<button type="button" class="gp-node" data-at="${spots[i].at}" aria-pressed="false" aria-describedby="gp-d${i}" style="--x:${spots[i].x}%;--y:${spots[i].y}%;--room:${room(spots[i])};--i:${i}"><span class="gp-star" aria-hidden="true"></span><span class="gp-label">${esc(d.name)}</span></button>`).join('')}
      </div>
      <div class="gp-panel">
        <p class="gp-hint" data-hint>Hover or tap a star to see what that path is about.</p>
        <p class="gp-title" data-title></p>
        <p class="gp-desc" data-desc></p>
        <div class="gp-ex" data-ex hidden>
          <p class="gp-ex-label">Example projects</p>
          <ul class="gp-ex-list" data-ex-list></ul>
        </div>
      </div>
      <div hidden>${data.map((d, i) => `<span id="gp-d${i}">${d.html}</span>`).join('')}</div>`;

    const nodes = $$('.gp-node', root);
    const lines = $$('.gp-line', root);
    const hint = $('[data-hint]', root);
    const title = $('[data-title]', root);
    const desc = $('[data-desc]', root);
    const ex = $('[data-ex]', root);
    const exList = $('[data-ex-list]', root);
    let pinned = -1;

    function show(i) {
      nodes.forEach((b, k) => {
        b.classList.toggle('is-shown', k === i);
        b.setAttribute('aria-pressed', String(k === pinned));
      });
      lines.forEach((l) => l.classList.toggle('is-lit', +l.dataset.a === i || +l.dataset.b === i));
      title.textContent = data[i].name;
      desc.innerHTML = data[i].html;
      exList.innerHTML = data[i].examples.map((x) => `<li>${x}</li>`).join('');
      ex.hidden = !data[i].examples.length;
      hint.textContent = pinned === i ? 'Kept open. Click another star to switch.' : 'Click this star to keep it open.';
      root.dataset.state = pinned === i ? 'pinned' : 'preview';
    }
    nodes.forEach((b, i) => {
      // until you click one, the star under the mouse (or in keyboard focus) is the one shown
      b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && pinned < 0) show(i); });
      b.addEventListener('focus', () => { if (pinned < 0) show(i); });
      // once you click one, it stays until you click another
      b.addEventListener('click', () => {
        pinned = i;
        show(i);
        const ideas = $$('li', exList).map((x) => x.textContent.trim());
        announce(`${data[i].name}: ${desc.textContent.trim()}${ideas.length ? ` Example projects: ${ideas.join(' ')}` : ''}`);
        // on a phone the panel sits below the stars: make sure the result of the click is on screen
        if (matchMedia('(max-width: 760px)').matches) {
          $('.gp-panel', root).scrollIntoView({ block: 'nearest', behavior: document.documentElement.classList.contains('calm') ? 'auto' : 'smooth' });
        }
      });
    });

    list.hidden = true;
    list.classList.add('gp-source');
    list.after(root);
  }
  starGraph();
})();
