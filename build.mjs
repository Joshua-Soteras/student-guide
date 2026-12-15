// Builds the Student Guide: renders content/*.md into dist/index.html.
//
//   npm run build    render the site into dist/
//   npm run check    build, then verify nothing from the Markdown was dropped
//
// The Markdown is the single source of truth. This script only decides how each piece LOOKS
// (cards, callouts, the XYZ diagram, the STAR table, the interview timeline); it never rewrites
// the guide's wording. See README.md for the writing conventions it recognises.

import { Marked, marked } from 'marked';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DIST = join(ROOT, 'dist');
const CHECK = process.argv.includes('--check');

const AUTHOR = { name: 'Joshua Soteras', site: 'https://soteras.dev/' };
const MAIN_MD = 'content/student-guide-content.md';
const EXTRA_DIR = 'content/sections';

// ── small helpers ────────────────────────────────────────────────────────────
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slug = (s) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// External links open in a new tab, and say so for screen readers.
marked.use({
  gfm: true,
  renderer: {
    link({ href, title, tokens }) {
      const text = this.parser.parseInline(tokens);
      const t = title ? ` title="${esc(title)}"` : '';
      if (/^https?:\/\//i.test(href)) {
        return `<a href="${esc(href)}"${t} target="_blank" rel="noopener noreferrer">${text}<span class="sr-only"> (opens in a new tab)</span></a>`;
      }
      return `<a href="${esc(href)}"${t}>${text}</a>`;
    },
  },
});

const P = (tokens) => {
  const t = [...tokens];
  t.links = Object.create(null);
  return marked.parser(t);
};
const PI = (tokens) => marked.Parser.parseInline(tokens);

// ── icons (inline SVG, decorative) ───────────────────────────────────────────
const svg = (d) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
const ICONS = {
  tip: svg('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>'),
  note: svg('<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v5h1"/>'),
  example: svg('<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
  highlight: svg('<path d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.3 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8z"/>'),
};

const callout = (kind, title, inner, extra = '') =>
  `<div class="callout callout-${kind}${extra ? ' ' + extra : ''}" role="note"><div class="callout-title">${ICONS[kind]}<span>${title}</span></div><div class="callout-body">${inner}</div></div>`;

// ── paragraph pattern helpers ────────────────────────────────────────────────
const stripLead = (t) => ({ ...t, text: t.text.replace(/^\s*\n/, ''), raw: t.raw.replace(/^\s*\n/, '') });
const trimStart = (t) => ({ ...t, text: t.text.replace(/^\s+/, ''), raw: t.raw.replace(/^\s+/, '') });
const isBlank = (t) => t.type === 'text' && t.text.trim() === '';

/** "**Label**" on its own line, optionally followed by text on the next line (not a bold lead-in). */
function labelOf(p) {
  if (p?.type !== 'paragraph') return null;
  const [first, ...rest] = p.tokens;
  if (first?.type !== 'strong') return null;
  if (rest.length && !(rest[0].type === 'text' && /^\s*\n/.test(rest[0].text))) return null;
  const restTokens = rest.map((t, i) => (i === 0 ? stripLead(t) : t));
  return { label: first.text.trim(), rest: restTokens, hasRest: restTokens.some((t) => !isBlank(t)) };
}
/** "*Tip:* ..." or "*Note:* ..." */
function emLabelOf(p) {
  if (p?.type !== 'paragraph') return null;
  const [first, ...rest] = p.tokens;
  if (first?.type !== 'em' || !/^(tip|note):?$/i.test(first.text.trim())) return null;
  return { kind: first.text.trim().replace(/:$/, '').toLowerCase(), rest: rest.map((t, i) => (i === 0 ? trimStart(t) : t)) };
}
/** "**Disclaimer:** text on the same line" */
function disclaimerOf(p) {
  if (p?.type !== 'paragraph') return null;
  const [first, ...rest] = p.tokens;
  if (first?.type !== 'strong' || !/^disclaimer:?$/i.test(first.text.trim())) return null;
  return { rest: rest.map((t, i) => (i === 0 ? trimStart(t) : t)) };
}
const pseudoParagraph = (tokens) => ({ type: 'paragraph', raw: '', text: '', tokens });
const nextIdx = (blocks, i) => {
  let j = i + 1;
  while (blocks[j]?.type === 'space') j++;
  return j;
};
const isNumbered = (lab) => lab && /^\d+\.\s+\S/.test(lab.label);

// ── the Google XYZ pieces ────────────────────────────────────────────────────
const pills = (html) => html.replace(/\[([XYZ])\]/g, (_, l) => `<span class="pill pill-${l.toLowerCase()}">[${l}]</span>`);

function renderFormula(bq) {
  return `<figure class="formula" aria-label="The Google XYZ formula"><p class="formula-line">${pills(P(bq.tokens).replace(/<\/?p>/g, '').trim())}</p></figure>`;
}
/** A list whose items start "**X (Accomplishment):**" becomes three colour-coded cards. */
function xyzCards(list) {
  const items = list.items.map((it) => {
    const first = it.tokens?.[0]?.tokens ?? [];
    const m = first[0]?.type === 'strong' && /^([XYZ]) \((.+?)\):?$/.exec(first[0].text.trim());
    return m ? { letter: m[1], name: m[2], rest: first.slice(1).map((t, i) => (i === 0 ? trimStart(t) : t)) } : null;
  });
  if (!items.length || items.some((x) => !x)) return null;
  return `<ul class="xyz-cards">${items
    .map(
      (x) =>
        `<li class="xyz-card xyz-${x.letter.toLowerCase()}"><span class="xyz-letter" aria-hidden="true">${x.letter}</span><div><h4>${x.letter}: ${esc(x.name)}</h4><p>${PI(x.rest)}</p></div></li>`,
    )
    .join('')}</ul>`;
}

// ── the STAR table ───────────────────────────────────────────────────────────
function renderTable(t) {
  const heads = t.header.map((h) => PI(h.tokens));
  const plainHeads = t.header.map((h) => h.text);
  const rows = t.rows
    .map((r) => {
      const first = r[0].text.replace(/\*/g, '').trim();
      const letter = /^([STAR]):/.exec(first)?.[1];
      const cells = r
        .map((c, ci) =>
          ci === 0
            ? `<th scope="row" data-label="${esc(plainHeads[0])}">${PI(c.tokens)}</th>`
            : `<td data-label="${esc(plainHeads[ci])}">${PI(c.tokens)}</td>`,
        )
        .join('');
      return `<tr${letter ? ` class="star-${letter.toLowerCase()}"` : ''}>${cells}</tr>`;
    })
    .join('');
  return `<div class="table-wrap"><table class="star-table"><thead><tr>${heads.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

// ── block rendering ──────────────────────────────────────────────────────────
function renderBlock(t) {
  if (t.type === 'blockquote') {
    if (/\[X\][\s\S]*\[Y\][\s\S]*\[Z\]/.test(t.text) && t.tokens.length === 1) return renderFormula(t);
    return `<blockquote class="quote">${P(t.tokens)}</blockquote>`;
  }
  if (t.type === 'list') {
    if (!t.ordered) {
      const cards = xyzCards(t);
      if (cards) return cards;
      // Before / After pairs
      if (t.items.length === 2 && t.items.every((it) => /^(before|after):?$/i.test(it.tokens?.[0]?.tokens?.[0]?.text?.trim() ?? ''))) {
        const li = t.items
          .map((it) => {
            const kind = it.tokens[0].tokens[0].text.trim().replace(/:$/, '').toLowerCase();
            const rest = it.tokens[0].tokens.slice(1).map((x, i) => (i === 0 ? trimStart(x) : x));
            return `<li class="ba ba-${kind}"><span class="ba-tag">${cap(kind)}</span><span>${pills(PI(rest))}</span></li>`;
          })
          .join('');
        return `<ul class="before-after">${li}</ul>`;
      }
    }
    // a bold title followed by a line break reads best on its own line
    return P([t]).replace(/(<li>(?:<p>)?<strong>[^<]*<\/strong>)\n/g, (_, a) => a.replace('<strong>', '<strong class="li-title">') + '\n');
  }
  if (t.type === 'table') return renderTable(t);
  if (t.type === 'paragraph' && /^Further reading:/.test(t.text)) return `<p class="further">${PI(t.tokens)}</p>`;
  return P([t]);
}

function renderBlocks(blocks) {
  const out = [];
  let i = 0;
  while (i < blocks.length) {
    const t = blocks[i];
    if (t.type === 'space') {
      i++;
      continue;
    }

    if (t.type === 'paragraph') {
      // *Tip:* / *Note:*
      const em = emLabelOf(t);
      if (em) {
        out.push(callout(em.kind, cap(em.kind), `<p>${PI(em.rest)}</p>`));
        i++;
        continue;
      }
      // **Disclaimer:**
      const dis = disclaimerOf(t);
      if (dis) {
        out.push(callout('note', 'Disclaimer', `<p>${PI(dis.rest)}</p>`));
        i++;
        continue;
      }
      // Resources:  (a list of links)
      if (t.text.trim() === 'Resources:' && blocks[nextIdx(blocks, i)]?.type === 'list') {
        const j = nextIdx(blocks, i);
        out.push(`<div class="resources"><h4 class="resources-title">Resources</h4>${P([blocks[j]])}</div>`);
        i = j + 1;
        continue;
      }

      const lab = labelOf(t);
      if (lab) {
        // 1. Phone screening ... → a timeline step, running until the next numbered label
        if (isNumbered(lab)) {
          const steps = [];
          while (i < blocks.length) {
            if (blocks[i].type === 'space') {
              i++;
              continue;
            }
            const l2 = labelOf(blocks[i]);
            if (!isNumbered(l2)) break;
            const body = [];
            if (l2.hasRest) body.push(pseudoParagraph(l2.rest));
            i++;
            while (i < blocks.length && !(blocks[i].type === 'paragraph' && isNumbered(labelOf(blocks[i])))) body.push(blocks[i++]);
            steps.push({ n: l2.label.match(/^(\d+)\./)[1], title: l2.label.replace(/^\d+\.\s+/, ''), html: renderBlocks(body) });
          }
          out.push(
            `<ol class="timeline">${steps
              .map((s) => `<li class="step"><span class="step-marker" aria-hidden="true">${s.n}</span><div class="step-body"><h4 class="step-title">${esc(s.title)}</h4>${s.html}</div></li>`)
              .join('')}</ol>`,
          );
          continue;
        }

        const j = nextIdx(blocks, i);
        const next = blocks[j];

        // **Tips** + list
        if (/^tips?$/i.test(lab.label) && !lab.hasRest && next?.type === 'list') {
          out.push(callout('tip', esc(lab.label), renderBlock(next)));
          i = j + 1;
          continue;
        }
        // **Example**, **A personal example**, **Example: natural story** ...
        if (/example/i.test(lab.label)) {
          const variant = /too robotic/i.test(lab.label) ? 'bad' : /natural/i.test(lab.label) ? 'good' : '';
          let inner;
          if (lab.hasRest) {
            inner = `<p>${PI(lab.rest)}</p>`;
            i++;
          } else if (next) {
            inner = renderBlock(next);
            i = j + 1;
          } else {
            i++;
            continue;
          }
          out.push(callout('example', esc(lab.label), inner, variant));
          continue;
        }
        // **Why it matters ...** followed by text on the next line
        if (lab.hasRest) {
          out.push(callout('highlight', esc(lab.label), `<p>${PI(lab.rest)}</p>`));
          i++;
          continue;
        }
        // **Label** + list, twice or more in a row → side-by-side cards (e.g. internship levels)
        if (next?.type === 'list') {
          const pairs = [];
          let k = i;
          while (true) {
            const l = labelOf(blocks[k]);
            const n = blocks[nextIdx(blocks, k)];
            if (l && !l.hasRest && !isNumbered(l) && !/^tips?$/i.test(l.label) && !/example/i.test(l.label) && n?.type === 'list') {
              pairs.push({ label: l.label, list: n });
              k = nextIdx(blocks, k) + 1;
              while (blocks[k]?.type === 'space') k++;
              if (k >= blocks.length) break;
            } else break;
          }
          if (pairs.length >= 2 && pairs.length <= 3) {
            out.push(
              `<div class="level-cards">${pairs.map((p) => `<div class="level-card"><h4>${esc(p.label)}</h4>${P([p.list])}</div>`).join('')}</div>`,
            );
            i = k;
            continue;
          }
        }
        // a plain titled block
        if (next && (next.type === 'list' || next.type === 'blockquote' || next.type === 'paragraph')) {
          out.push(`<div class="labeled"><h4 class="labeled-title">${esc(lab.label)}</h4>${renderBlock(next)}</div>`);
          i = j + 1;
          continue;
        }
      }
    }

    out.push(renderBlock(t));
    i++;
  }
  return out.join('\n');
}

// ── read + model the Markdown ────────────────────────────────────────────────
const usedIds = new Set();
const uniqueId = (base) => {
  let id = base || 'section';
  for (let n = 2; usedIds.has(id); n++) id = `${base}-${n}`;
  usedIds.add(id);
  return id;
};

function loadSources() {
  const parts = [{ file: MAIN_MD, md: read(MAIN_MD) }];
  const dir = join(ROOT, EXTRA_DIR);
  if (existsSync(dir)) {
    for (const f of readdirSync(dir).filter((f) => f.endsWith('.md')).sort()) {
      parts.push({ file: `${EXTRA_DIR}/${f}`, md: read(`${EXTRA_DIR}/${f}`) });
    }
  }
  return parts;
}

function model(parts) {
  const sections = [];
  let docTitle = null;
  for (const { md } of parts) {
    const tokens = marked.lexer(md);
    let sec = null;
    let sub = null;
    for (const t of tokens) {
      if (t.type === 'space') continue;
      if (t.type === 'heading' && t.depth === 1) {
        docTitle ??= t.text;
      } else if (t.type === 'heading' && t.depth === 2) {
        const m = /^Section\s+(\d+):\s*(.+)$/i.exec(t.text);
        const title = m ? m[2] : t.text;
        sec = {
          id: uniqueId(m ? `section-${m[1]}` : slug(title)),
          num: m ? m[1] : null,
          kicker: m ? `Section ${m[1]}` : /^intro/i.test(t.text) ? 'Start here' : '',
          title,
          titleHtml: m ? PI(marked.lexer(m[2])[0].tokens) : PI(t.tokens),
          lead: [],
          subs: [],
        };
        sections.push(sec);
        sub = null;
      } else if (t.type === 'heading' && t.depth === 3 && sec) {
        sub = { id: uniqueId(slug(t.text)), title: t.text, titleHtml: PI(t.tokens), blocks: [] };
        sec.subs.push(sub);
      } else if (sec) {
        (sub ? sub.blocks : sec.lead).push(t);
      }
    }
  }
  return { docTitle, sections };
}

// ── the resume illustration (Resume Building → after the XYZ formula) ───────
function resumeCard() {
  const notes = existsSync(join(ROOT, 'content/resume-notes.json')) ? JSON.parse(read('content/resume-notes.json')) : [];
  const noteList = notes.length
    ? `<h4 class="labeled-title">What to notice</h4><dl class="notes">${notes
        .map((n) => `<div><dt>${esc(n.heading)}</dt><dd>${n.html}</dd></div>`)
        .join('')}</dl>`
    : '';
  return `<p>Here is a one-page resume with the formula highlighted: <span class="pill pill-x">yellow</span> marks X (what was accomplished), <span class="pill pill-y">green</span> marks Y (the measurement), and <span class="pill pill-z">blue</span> marks Z (what was done). The highlights are applied only to Experience, Projects, and Leadership.</p>
<figure class="resume-figure">
  <a href="assets/resume-highlighted.pdf" target="_blank" rel="noopener noreferrer"><img src="assets/resume-highlighted.png" width="1445" height="1870" loading="lazy" decoding="async" alt="A one-page software engineering resume with the Experience, Projects and Leadership bullets highlighted in yellow (X), green (Y) and blue (Z). Open the PDF for the full text."></a>
  <figcaption>Tap the resume to open the PDF, or <a href="assets/resume-highlighted.pdf" download>download it</a>. Phone and email were removed from this copy for privacy.</figcaption>
</figure>
${noteList}`;
}

// ── assemble the page ────────────────────────────────────────────────────────
function build() {
  const parts = loadSources();
  const { docTitle, sections } = model(parts);
  const words = parts.reduce((n, p) => n + p.md.split(/\s+/).filter(Boolean).length, 0);
  const minutes = Math.max(1, Math.round(words / 220));

  // inject the resume illustration
  for (const s of sections) {
    if (!/resume building/i.test(s.title)) continue;
    const at = s.subs.findIndex((x) => /google xyz formula/i.test(x.title));
    if (at >= 0) {
      s.subs.splice(at + 1, 0, { id: uniqueId('resume-example'), title: 'See it on a real resume', titleHtml: 'See it on a real resume', html: resumeCard(), blocks: [] });
    }
  }

  const sectionHtml = sections
    .map((s) => {
      const badge = s.num ? `<span class="section-num" aria-hidden="true">${s.num}</span>` : '';
      const lead = s.lead.length ? `<div class="section-lead">${renderBlocks(s.lead)}</div>` : '';
      const cards = s.subs
        .map((c) => {
          const key = /^key takeaway/i.test(c.title) ? ' card-key' : '';
          return `<section class="card${key}" id="${c.id}"><h3 class="card-title">${c.titleHtml}</h3><div class="card-body">${c.html ?? renderBlocks(c.blocks)}</div></section>`;
        })
        .join('\n');
      return `<section class="section" id="${s.id}" data-section aria-labelledby="${s.id}-h">
  <header class="section-head">${badge}<div>${s.kicker ? `<p class="kicker">${esc(s.kicker)}</p>` : ''}<h2 id="${s.id}-h">${s.titleHtml}</h2></div></header>
  ${lead}
  ${cards}
</section>`;
    })
    .join('\n');

  let content = sectionHtml.replace(/<strong>\[([XYZ])\]<\/strong>/g, (_, l) => `<span class="pill pill-${l.toLowerCase()}">[${l}]</span>`);

  const toc = sections
    .map(
      (s) =>
        `<li class="toc-item" data-toc="${s.id}"><a class="toc-link" href="#${s.id}">${s.num ? `<span class="toc-num" aria-hidden="true">${s.num}</span>` : '<span class="toc-num toc-num-dot" aria-hidden="true"></span>'}<span>${s.titleHtml}</span></a>${
          s.subs.length
            ? `<ol class="toc-sub">${s.subs.map((c) => `<li><a href="#${c.id}" data-toc="${c.id}">${c.titleHtml}</a></li>`).join('')}</ol>`
            : ''
        }</li>`,
    )
    .join('\n');

  const title = (docTitle ?? 'Student Guide').split(':')[0].trim();
  const resumeSection = sections.find((s) => /resume building/i.test(s.title));
  const first = sections[0];
  const description = 'A practical guide for computer science students on finding their niche, landing internships, building a resume, and acing tech interviews.';

  const css = read('src/styles.css');
  const js = read('src/app.js');
  const ver = (s) => createHash('sha1').update(s).digest('hex').slice(0, 8);

  const html = read('src/template.html')
    .replaceAll('{{title}}', esc(title))
    .replaceAll('{{description}}', esc(description))
    .replaceAll('{{sectionCount}}', String(sections.filter((s) => s.num).length || sections.length))
    .replaceAll('{{minutes}}', String(minutes))
    .replaceAll('{{firstId}}', first?.id ?? '')
    .replaceAll('{{resumeId}}', resumeSection?.id ?? first?.id ?? '')
    .replaceAll('{{toc}}', toc)
    .replaceAll('{{authorName}}', esc(AUTHOR.name))
    .replaceAll('{{authorSite}}', esc(AUTHOR.site))
    .replaceAll('{{cssVer}}', ver(css))
    .replaceAll('{{jsVer}}', ver(js))
    .replaceAll('{{content}}', content);

  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });
  writeFileSync(join(DIST, 'index.html'), html);
  writeFileSync(join(DIST, 'styles.css'), css);
  writeFileSync(join(DIST, 'app.js'), js);
  if (existsSync(join(ROOT, 'public'))) cpSync(join(ROOT, 'public'), DIST, { recursive: true });
  writeFileSync(join(DIST, '.nojekyll'), '');

  const cards = sections.reduce((n, s) => n + s.subs.length, 0);
  console.log(`built ${sections.length} sections, ${cards} cards, ${words} words (~${minutes} min) -> dist/index.html`);
  return { parts, html, sections };
}

// ── --check: verify the page kept everything the Markdown says ──────────────
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');
const words = (s) => decode(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean);

function check({ parts, html }) {
  const problems = [];
  // 1. every word of the Markdown appears, in order, in the rendered guide
  const plain = new Marked();
  // (the document's own <h1> title becomes the page's hero heading, which sits outside <main>)
  const want = parts.flatMap((p) => words(plain.parse(p.md).replace(/<h1[^>]*>[\s\S]*?<\/h1>/, ' ').replace(/<[^>]+>/g, ' ')));
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  const have = words(main.replace(/<span class="sr-only">[\s\S]*?<\/span>/g, ' ').replace(/<[^>]+>/g, ' '));
  let h = 0;
  for (let w = 0; w < want.length; w++) {
    while (h < have.length && have[h] !== want[w]) h++;
    if (h >= have.length) {
      problems.push(`text missing or out of order near: "${want.slice(Math.max(0, w - 3), w + 4).join(' ')}"`);
      break;
    }
    h++;
  }
  // 2. every link in the Markdown is on the page
  const hrefs = new Set(parts.flatMap((p) => [...p.md.matchAll(/\]\((https?:[^)\s]+)\)/g)].map((m) => m[1])));
  const pageHrefs = new Set([...html.matchAll(/href="([^"]+)"/g)].map((m) => decode(m[1])));
  for (const u of hrefs) if (!pageHrefs.has(u)) problems.push(`link missing: ${u}`);
  // 3. ids are unique and every in-page link has a target
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) problems.push(`duplicate id: ${id}`);
  for (const m of html.matchAll(/href="#([^"]+)"/g)) if (!ids.includes(m[1])) problems.push(`broken in-page link: #${m[1]}`);
  // 4. images have alt text; external links are safe
  for (const m of html.matchAll(/<img\b[^>]*>/g)) if (!/\salt="[^"]+"/.test(m[0])) problems.push(`image without alt text: ${m[0].slice(0, 60)}`);
  for (const m of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) if (!/rel="[^"]*noopener/.test(m[0])) problems.push('target=_blank link without rel=noopener');

  console.log(`check: ${want.length} words from the Markdown, ${hrefs.size} links, ${ids.length} ids`);
  if (problems.length) {
    console.error('CHECK FAILED:\n - ' + problems.join('\n - '));
    process.exit(1);
  }
  console.log('check passed: nothing from the Markdown was dropped');
}

const result = build();
if (CHECK) check(result);
