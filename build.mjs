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
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentHash } from './pdf-hash.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DIST = join(ROOT, 'dist');
const CHECK = process.argv.includes('--check');

// The night sky behind the page: the same sky as soteras.dev (fine star field, a few twinkling stars,
// three banks of drifting cloud, same seed), with no moon. Plain HTML and CSS, so it also works with
// scripts off. Calm mode, reduced motion and the dawn theme quiet it.
function skyHtml() {
  const rng = (seed) => {
    let a = seed;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const rand = rng(15);
  const stars = Array.from({ length: 80 }, () => {
    const roll = rand();
    return { x: rand() * 100, y: rand() * 100, size: roll < 0.1 ? 2.5 : roll < 0.4 ? 1.6 : 1, dur: 3 + rand() * 5, delay: rand() * 6 };
  });
  // very faint extra stars: tiny, pale, slow
  const dim = Array.from({ length: 26 }, () => ({ x: rand() * 100, y: rand() * 100, size: rand() < 0.25 ? 1.5 : 1, dur: 5 + rand() * 6, delay: rand() * 9 }));
  // cloud banks, far to near; the nearer ones drift faster
  const clouds = [
    { name: 'veil', dur: 260 },
    { name: 'bank', dur: 170 },
    { name: 'puffs', dur: 120 },
  ];
  const f = (n) => n.toFixed(2);
  const dot = (cls, x) => `<span class="${cls}" style="left:${f(x.x)}%;top:${f(x.y)}%;width:${x.size}px;height:${x.size}px;--dur:${f(x.dur)}s;--delay:${f(x.delay)}s"></span>`;
  return [
    '<div class="sky" aria-hidden="true">',
    '<div class="sky-night">',
    '<div class="sky-stars"></div>',
    ...stars.map((x) => dot('star', x)),
    ...dim.map((x) => dot('star star-dim', x)),
    '</div>',
    ...clouds.map((c) => `<div class="cloud-layer" style="background-image:url(assets/sky/cloud-${c.name}.webp);--dur:${c.dur}s"></div>`),
    '<div class="sky-vignette"></div>',
    '</div>',
  ].join('');
}

// The downloadable PDF of the whole guide (made by `npm run pdf`, kept in public/assets). The link under the
// intro buttons only appears when the file exists, so the page never links to nothing.
const PDF = 'public/assets/student-guide.pdf';
function pdfLinkHtml() {
  const file = join(ROOT, PDF);
  if (!existsSync(file)) return '';
  const bytes = statSync(file).size;
  const size = bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
  const icon = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></svg>';
  return `<p class="hero-pdf"><a href="assets/student-guide.pdf" download>${icon}Download the whole guide as a PDF</a><span>${size}. Upload it to an AI chat and ask it questions.</span></p>`;
}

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

// ── logo tiles for "Required materials" (decorative) ─────────────────────────
// The shapes are from Simple Icons (CC0). Each is drawn in its brand's own colour on a small white tile (see .brand
// in styles.css). They are added here by matching the item's title, so the Markdown stays plain text.
const BRAND_PATH = {
  docs: 'M14.727 6.727H14V0H4.91c-.905 0-1.637.732-1.637 1.636v20.728c0 .904.732 1.636 1.636 1.636h14.182c.904 0 1.636-.732 1.636-1.636V6.727h-6zm-.545 10.455H7.09v-1.364h7.09v1.364zm2.727-3.273H7.091v-1.364h9.818v1.364zm0-3.273H7.091V9.273h9.818v1.363zM14.727 6h6l-6-6v6z',
  linkedin: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z',
  gmail: 'M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z',
  outlook: 'M7.88 12.04q0 .45-.11.87-.1.41-.33.74-.22.33-.58.52-.37.2-.87.2t-.85-.2q-.35-.21-.57-.55-.22-.33-.33-.75-.1-.42-.1-.86t.1-.87q.1-.43.34-.76.22-.34.59-.54.36-.2.87-.2t.86.2q.35.21.57.55.22.34.31.77.1.43.1.88zM24 12v9.38q0 .46-.33.8-.33.32-.8.32H7.13q-.46 0-.8-.33-.32-.33-.32-.8V18H1q-.41 0-.7-.3-.3-.29-.3-.7V7q0-.41.3-.7Q.58 6 1 6h6.5V2.55q0-.44.3-.75.3-.3.75-.3h12.9q.44 0 .75.3.3.3.3.75V10.85l1.24.72h.01q.1.07.18.18.07.12.07.25zm-6-8.25v3h3v-3zm0 4.5v3h3v-3zm0 4.5v1.83l3.05-1.83zm-5.25-9v3h3.75v-3zm0 4.5v3h3.75v-3zm0 4.5v2.03l2.41 1.5 1.34-.8v-2.73zM9 3.75V6h2l.13.01.12.04v-2.3zM5.98 15.98q.9 0 1.6-.3.7-.32 1.19-.86.48-.55.73-1.28.25-.74.25-1.61 0-.83-.25-1.55-.24-.71-.71-1.24t-1.15-.83q-.68-.3-1.55-.3-.92 0-1.64.3-.71.3-1.2.85-.5.54-.75 1.3-.25.74-.25 1.63 0 .85.26 1.56.26.72.74 1.23.48.52 1.17.81.69.3 1.56.3zM7.5 21h12.39L12 16.08V17q0 .41-.3.7-.29.3-.7.3H7.5zm15-.13v-7.24l-5.9 3.54Z',
  github: 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12',
};
const brandTile = (key) =>
  `<span class="brand brand-${key}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="${BRAND_PATH[key]}"/></svg></span>`;
// item title -> which logos sit beside it
const REQUIRED_LOGOS = [
  [/^resume$/i, ['docs']],
  [/^linkedin$/i, ['linkedin']],
  [/e-?mail/i, ['gmail', 'outlook']],
  [/^github/i, ['github']],
];
/** Small, purely visual additions to a card's HTML. Never changes a word. */
function decorateCard(id, html) {
  if (id !== 'required-materials') return html;
  return html
    // the numbers are drawn inside each item's header so they line up with the logo (role keeps it a list for screen readers)
    .replace(/<ol>/, '<ol class="req-list" role="list">')
    .replace(/<strong class="li-title">([^<]*)<\/strong>/g, (m, title) => {
      const hit = REQUIRED_LOGOS.find(([re]) => re.test(title.trim()));
      const tiles = hit ? `<span class="req-icons" aria-hidden="true">${hit[1].map(brandTile).join('')}</span>` : '';
      return `<span class="req-head">${tiles}${m}</span>`;
    })
    // a paragraph that is only a sign-up link becomes a button-style link
    .replace(/<p>(<a href="https:\/\/(?:www\.linkedin\.com|github\.com)\/signup"[^>]*>[\s\S]*?<\/a>)<\/p>/g, '<p class="req-action">$1</p>');
}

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
  // "*Tip:*" is a plain tip; "*Tip: Resume Template!!*" is a featured tip with its own title that pulses to get noticed
  const m = first?.type === 'em' ? /^(tip|note)(?::\s*(.*))?$/i.exec(first.text.trim()) : null;
  if (!m) return null;
  return { kind: m[1].toLowerCase(), label: m[2] ? `${cap(m[1].toLowerCase())}: ${m[2].trim()}` : '', rest: rest.map((t, i) => (i === 0 ? trimStart(t) : t)) };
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
        out.push(callout(em.kind, em.label ? esc(em.label) : cap(em.kind), `<p>${PI(em.rest)}</p>`, em.label ? 'callout-featured' : ''));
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
  <figcaption class="print-caption">Resume example. Phone and email were removed from this copy for privacy.</figcaption>
</figure>
${noteList}`;
}

// ── interactive "Try it" cards ───────────────────────────────────────────────
// These are only shown when JavaScript runs (src/tools.js wires them up); without it they stay hidden.
// The placeholders reuse the examples already written in the guide.
const toolCard = (id, title, html, tool) => ({ id: uniqueId(id), title, titleHtml: esc(title), html, blocks: [], tool });

const xyzField = (l, label, placeholder, hint) =>
  `<div class="field"><label for="xyz-${l}"><span class="pill pill-${l}">${l.toUpperCase()}</span> ${label}</label><input id="xyz-${l}" name="${l}" type="text" autocomplete="off" spellcheck="true" placeholder="${esc(placeholder)}" aria-describedby="xyz-${l}-hint"><p class="hint" id="xyz-${l}-hint">${hint}</p></div>`;

const xyzTool = () => `<p>Fill in the three parts and your bullet builds as you type. Everything stays on your device, and your words are saved so you can come back to them.</p>
<form class="tool-form" data-xyz-form novalidate>
  ${xyzField('x', 'What did you accomplish?', 'Cut average ticket response time', 'Start with a strong action verb, like Cut, Grew, or Launched.')}
  ${xyzField('y', 'How do you measure it?', 'from 12 hours to under 2 hours', 'Use a number: a percentage, time saved, users, or scale.')}
  ${xyzField('z', 'What did you do to get there?', 'by creating canned replies and an internal troubleshooting guide', 'Name the tools or the steps you used.')}
</form>
<div class="tool-out">
  <p class="tool-label" id="xyz-out-label">Your bullet</p>
  <p class="xyz-bullet" data-bullet aria-labelledby="xyz-out-label"></p>
  <ul class="tool-checks" data-checks aria-label="Quick checks"></ul>
  <div class="tool-actions">
    <button type="button" class="btn btn-primary" data-copy>Copy bullet</button>
    <button type="button" class="btn" data-clear>Start over</button>
    <span class="tool-status" role="status" data-status></span>
  </div>
</div>`;

const STAR_PARTS = [
  ['s', 'Situation', 'Set the scene and give context.', "During my internship, our team's weekly reports took six hours to compile by hand."],
  ['t', 'Task', 'Explain your responsibility or goal.', 'I was asked to find a way to speed this up before the next quarterly review.'],
  ['a', 'Action', 'Describe the specific steps you took.', 'I wrote a Python script and a SQL pipeline to automate data collection, then built a dashboard and trained teammates to use it.'],
  ['r', 'Result', 'Share the outcome, ideally with numbers.', 'Reporting time dropped from 6 hours to 2.4 hours, a 40% efficiency gain, and the team adopted it for every report.'],
];
const starTool = () => `<p>The guide suggests preparing 4 to 6 stories. Pick a slot, write each part in your own words, then read it back as one story.</p>
<div class="story-tabs" role="group" aria-label="Your stories" data-tabs></div>
<form class="tool-form" data-star-form novalidate>
  <div class="field"><label for="star-title">Name this story <span class="opt">(optional)</span></label><input id="star-title" name="title" type="text" autocomplete="off" placeholder="Automating the weekly reports"></div>
  ${STAR_PARTS.map(
    ([l, name, hint, ph]) =>
      `<div class="field"><label for="star-${l}"><span class="star-chip star-chip-${l}">${l.toUpperCase()}</span> ${name}</label><p class="hint" id="star-${l}-hint">${hint}</p><textarea id="star-${l}" name="${l}" rows="3" placeholder="${esc(ph)}" aria-describedby="star-${l}-hint"></textarea></div>`,
  ).join('\n  ')}
</form>
<div class="tool-out">
  <p class="tool-label" id="star-out-label">Read it back</p>
  <p class="star-story" data-story aria-labelledby="star-out-label"></p>
  <p class="tool-meta" data-meta></p>
  <ul class="tool-checks" data-checks aria-label="Quick checks"></ul>
  <p class="hint">Say it out loud as a story. You don't need to say "the situation was..." or name the parts.</p>
  <div class="tool-actions">
    <button type="button" class="btn btn-primary" data-copy>Copy story</button>
    <button type="button" class="btn" data-clear>Clear this story</button>
    <span class="tool-status" role="status" data-status></span>
  </div>
</div>`;

const practiceTool = () => {
  const cards = JSON.parse(read('content/practice-cards.json'));
  PRACTICE = cards;
  return `<p>Pick a card, then answer out loud: to a mirror, a friend, or a voice memo. Flip it to see what the guide says. Use the timer if it helps you stay on track.</p>
<ol class="practice-list" data-practice>
${cards.map((c) => `  <li data-card="${esc(c.card)}"><p class="pq">${esc(c.q)}</p><p class="pa">${esc(c.a)}</p></li>`).join('\n')}
</ol>`;
};
let PRACTICE = [];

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
      const ex = s.subs.findIndex((x) => x.id === 'resume-example');
      s.subs.splice(ex + 1, 0, toolCard('try-xyz', 'Try it: build an XYZ bullet', xyzTool(), 'xyz'));
    }
  }
  for (const s of sections) {
    if (!/job interviews/i.test(s.title)) continue;
    const at = s.subs.findIndex((x) => /advice, tips, and tricks/i.test(x.title));
    s.subs.splice(at >= 0 ? at + 1 : s.subs.length, 0, toolCard('try-star', 'Try it: build your STAR stories', starTool(), 'star'));
    s.subs.push(toolCard('try-practice', 'Try it: practice interview questions', practiceTool(), 'practice'));
  }

  // ids the hub checklist and the practice cards point to must exist
  const cardIds = new Set(sections.flatMap((s) => s.subs.map((c) => c.id)));
  const paths = JSON.parse(read('content/paths.json'));
  const refs = [
    ...paths.checklist.flatMap((g) => g.items.map((i) => i.card)),
    ...PRACTICE.map((c) => c.card),
  ];
  const missingRefs = [...new Set(refs.filter((id) => !cardIds.has(id)))];
  if (missingRefs.length) {
    console.error(`content/paths.json or content/practice-cards.json points at cards that do not exist: ${missingRefs.join(', ')}`);
    process.exit(1);
  }

  const sectionHtml = sections
    .map((s) => {
      const badge = s.num ? `<span class="section-num" aria-hidden="true">${s.num}</span>` : '';
      const lead = s.lead.length ? `<div class="section-lead">${renderBlocks(s.lead)}</div>` : '';
      const cards = s.subs
        .map((c) => {
          const key = (/^key takeaway/i.test(c.title) ? ' card-key' : '') + (c.tool ? ' card-tool' : '');
          const data = c.tool ? ` data-tool="${c.tool}"` : '';
          return `<section class="card${key}" id="${c.id}"${data}><h3 class="card-title">${c.titleHtml}</h3><div class="card-body">${decorateCard(c.id, c.html ?? renderBlocks(c.blocks))}</div></section>`;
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
            ? `<ol class="toc-sub">${s.subs.map((c) => `<li${c.tool ? ' class="toc-tool"' : ''}><a href="#${c.id}" data-toc="${c.id}">${c.titleHtml}</a></li>`).join('')}</ol>`
            : ''
        }</li>`,
    )
    .join('\n');

  // A plain contents list for page 1 of the PDF (hidden on screen): each section, then its cards.
  const printContents =
    '<nav class="print-contents" aria-label="Contents"><h2>Contents</h2><ul>' +
    sections
      .map((s) => `<li>${s.num ? `Section ${s.num}: ` : ''}${s.titleHtml}<ul>${s.subs.filter((c) => !c.tool).map((c) => `<li>${c.titleHtml}</li>`).join('')}</ul></li>`)
      .join('') +
    '</ul></nav>';

  const title = (docTitle ?? 'Student Guide').split(':')[0].trim();
  const resumeSection = sections.find((s) => /resume building/i.test(s.title));
  const first = sections[0];
  const firstChapter = sections.find((s) => s.num) ?? first;
  const description = 'A practical guide for computer science students on finding their niche, landing internships, building a resume, and acing tech interviews.';

  const css = read('src/styles.css');
  const js = read('src/app.js');
  const tools = read('src/tools.js');
  const ver = (s) => createHash('sha1').update(s).digest('hex').slice(0, 8);

  const html = read('src/template.html')
    .replaceAll('{{title}}', esc(title))
    .replaceAll('{{description}}', esc(description))
    .replaceAll('{{sectionCount}}', String(sections.filter((s) => s.num).length || sections.length))
    .replaceAll('{{minutes}}', String(minutes))
    .replaceAll('{{firstId}}', firstChapter?.id ?? '')
    .replaceAll('{{firstLabel}}', firstChapter?.num ? `Start with Section ${firstChapter.num}` : 'Start reading')
    .replaceAll('{{pathsJson}}', JSON.stringify(paths).replace(/</g, '\\u003c'))
    .replaceAll('{{resumeId}}', resumeSection?.id ?? first?.id ?? '')
    .replaceAll('{{toc}}', toc)
    .replaceAll('{{sky}}', skyHtml())
    .replaceAll('{{pdfLink}}', pdfLinkHtml())
    .replaceAll('{{printContents}}', printContents)
    .replaceAll('{{pdfDate}}', new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }))
    .replaceAll('{{authorName}}', esc(AUTHOR.name))
    .replaceAll('{{authorSite}}', esc(AUTHOR.site))
    .replaceAll('{{cssVer}}', ver(css))
    .replaceAll('{{jsVer}}', ver(js))
    .replaceAll('{{toolsVer}}', ver(tools))
    .replaceAll('{{content}}', content);

  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });
  writeFileSync(join(DIST, 'index.html'), html);
  writeFileSync(join(DIST, 'styles.css'), css);
  writeFileSync(join(DIST, 'app.js'), js);
  writeFileSync(join(DIST, 'tools.js'), tools);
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

  // 5. the downloadable PDF exists and was made from the current content
  if (!existsSync(join(ROOT, PDF))) problems.push(`${PDF} is missing: run \`npm run pdf\``);
  else if (!existsSync(join(ROOT, 'pdf-source.hash')) || read('pdf-source.hash').trim() !== contentHash(ROOT)) problems.push('the PDF is older than content/: run `npm run pdf` and commit the result');

  console.log(`check: ${want.length} words from the Markdown, ${hrefs.size} links, ${ids.length} ids`);
  if (problems.length) {
    console.error('CHECK FAILED:\n - ' + problems.join('\n - '));
    process.exit(1);
  }
  console.log('check passed: nothing from the Markdown was dropped');
}

const result = build();
if (CHECK) check(result);
