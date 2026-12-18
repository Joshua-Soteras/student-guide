# Student Guide

A one-page, mobile-friendly guide for computer science students on finding a niche, landing internships,
building a resume, and acing interviews. The text lives in Markdown; a small build script renders it into a
static site (`dist/`) that is deployed to GitHub Pages.

## Run it

```sh
npm install
npm run dev      # builds, serves http://localhost:4173 and rebuilds when you save a file
npm run build    # writes the site to dist/
npm run check    # builds, then fails if any word or link from the Markdown is missing from the page
npm run pdf      # remakes the downloadable PDF of the whole guide (needs Google Chrome)
```

Requires Node 20 or newer.

### The PDF download

The line under the intro buttons ("Download the whole guide as a PDF") links to `public/assets/student-guide.pdf`, so
students can upload the guide to an AI chat and ask it questions. `npm run pdf` makes it by printing the page with its
print styles with headless Chrome, so it is real text, not a picture. The print styles (`@media print` in
`src/styles.css`, also what a browser prints) are deliberately plain: black on white, one typeface, no icons, boxes or
colour, a contents list on page 1, page numbers, PDF bookmarks, every web address written out after its link, and the
STAR table as labelled rows so a text extractor reads it in order. **Run it again after you change anything in `content/`, then commit the PDF and
`pdf-source.hash`.** `npm run check` (and so the deploy) fails while the PDF is older than the content, so a stale copy
can never go live. The link only appears when the PDF exists.

## Edit the guide

**`content/student-guide-content.md` is the single source of truth.** Edit the words there and the page follows;
nothing in `build.mjs` rewrites the content, it only decides how each piece looks.

| In the Markdown | On the page |
| --- | --- |
| `## Section 3: Internships` | A numbered section (shows in the contents list) |
| `### Why internships matter` | A collapsible card inside that section |
| `*Tip:* ...` / `*Note:* ...` | A tip / note callout |
| `*Tip: Your Title!!* ...` | A featured tip: the same callout with your own title, and an outline that pulses slowly so it gets noticed (it stays lit, without pulsing, in Calm mode). Used once, for the resume template |
| `**Disclaimer:** ...` | A disclaimer callout |
| `**Tips**` followed by a list | A tips callout |
| `**Example**` followed by a quote or list | An example callout |
| `**Why it matters ...**` followed by a line of text | A highlighted callout |
| `Resources:` followed by a list of links | A resources panel |
| Two or three `**Label**` + list pairs in a row | Side-by-side cards |
| `**1. Title**` ... `**2. Title**` ... | A numbered timeline (used for interview stages) |
| A `> [X] ... [Y] ... [Z]` quote | The yellow / green / blue formula diagram |
| A table | A table that stacks into cards on phones |
| Any other `>` quote | A styled quote |

Links to other websites automatically open in a new tab and say so to screen readers.

## The look

It follows the portfolio (soteras.dev): the same teal-slate night sky as the portfolio (stars and drifting clouds, no moon), glass panels with thin borders, Cinzel headings and Fira Code labels. The portfolio's fireflies and moon are left out on purpose, to keep the page calm. **Night** is the default; **Dawn** is the pale version, and it is also what prints.

- All colours live in two palettes at the top of `src/styles.css` (the dawn values in `:root`, the night values under `html:not([data-theme="dawn"])`). Change a colour there and it changes everywhere. Blue marks "you are here" and anything clickable; copper marks things that are done.
- The sky is plain HTML and CSS made by `build.mjs` (`skyHtml`), with the same seed as the portfolio, so it is the same sky and works without scripts. "Reduce motion" stops the twinkling.
- The XYZ yellow, green and blue never change: they match the highlighter colours on the resume example.
- **Logos in "Required materials":** each item gets its logo(s) on a small white tile: a document for Resume, LinkedIn, Gmail and Outlook for Professional email, GitHub. They are added by `build.mjs` (`REQUIRED_LOGOS`, matched on the item's title, so the Markdown stays plain text) and, like the XYZ colours, keep each brand's own colour in both themes. The shapes come from Simple Icons (CC0). The sign-up links under LinkedIn and GitHub are ordinary Markdown links on their own line, and the build turns a lone sign-up link into a button.
- **Header logo and favicon:** a sheet of paper with a pencil (shapes from Lucide, ISC licence), the pencil in the copper accent colour.

## How the page behaves

With JavaScript on, the guide is a hub instead of one long scroll (without it, it is still one readable page):

- **One header bar:** the title, a timeline (Home, then one step per section) and the Comfort button, all on a single row. The current step is highlighted and a finished section turns copper with a tick. On wide screens the bar stays at the top; on phones it scrolls away and only the Comfort button stays. The timeline scrolls sideways on narrow screens.
- **Hub:** a tile for each section (marked "Finished" once you have scrolled to its end) and a saved checklist.
- **One section at a time, everything in it open.** There is nothing to click to reveal text: you just scroll. Each section ends with links to the previous and next section.
- **Comfort panel** (top right): time of day (Night or Dawn), text size, line spacing, body font, focus mode (hides the header and dims every card except the one in the middle of the screen) and reduce motion.
- **Star graph (Section 1, "Common paths within the field"):** the list becomes a constellation, one star per item, laid out like the Big Dipper (seven items, seven stars). Hover a star (or focus it with the keyboard) to see what it is. Click it to keep it open: it then stays on that star until you click a different one. It is built from the list in the Markdown, so the wording is still yours to edit there; with scripts off, and when printing, you get the plain list. Each item ends with `Example projects:` followed by a nested list, and those become the example projects shown under the star's description (edit, add or remove them in the Markdown; an item with no nested list just shows no examples). Add or remove an item and the stars rearrange themselves (into a zigzag if the count is not seven). The card is found by its id (`GRAPH_CARD` at the bottom of `src/tools.js`) and the star positions are the `DIPPER` list next to it.
- **"Try it" cards:** an XYZ bullet builder, a STAR story builder (six slots) and interview flashcards with an optional timer.
- Routing uses the URL hash (`#section-4`, `#the-star-method`), so every old link still works and the back button behaves.

Everything is saved in the browser's `localStorage` under one key (`student-guide:v1`). Nothing is sent anywhere, and there is no tracking.
"Clear my progress" in the Comfort panel removes the finished sections and the checklist; each tool has its own clear button for what you typed.

### Edit the hub without touching code

| File | What it controls |
| --- | --- |
| `content/paths.json` | The checklist items and the card each one links to |
| `content/practice-cards.json` | The interview flashcards (question, the guide's advice, and which card to link to) |

Both files point at cards by their id (the lowercase-with-dashes version of the card title, such as `the-star-method`; the three tool cards are
`try-xyz`, `try-star` and `try-practice`). `npm run build` stops with a clear message if an id does not exist.
The text in these two files is interface copy written for the hub, not part of the guide's Markdown, so it is not covered by `npm run check`.

## Add a section (for example, a Projects section)

Drop a new file in `content/sections/`. Files are added after the main guide, in filename order:

```md
<!-- content/sections/10-projects.md -->
## Section 7: Projects

Intro text for the section.

### Pick a project
Cards work exactly like the ones in the main guide.
```

No code changes are needed. The section gets a number, a contents entry, anchor links, and scroll tracking.
(Use `## Some Title` with no `Section N:` prefix for an unnumbered section.)

## The resume example

The "See it on a real resume" card sits after "The Google XYZ formula" in the Resume Building section.

- `public/assets/resume-highlighted.pdf` / `.png`: the highlighted resume. **Phone and email were removed from
  this copy.** Do not replace it with the original, which has personal contact details.
- `content/resume-notes.json`: the "What to notice" notes, taken from the annotated resume.

To update the resume, redact the contact details first, export a page image at about 170 dpi, then replace both
files in `public/assets/`.

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`: `npm ci`, `npm run check`, then publish `dist/` to GitHub
Pages. In the repository settings, set **Pages → Source** to **GitHub Actions** (once). The site uses only
relative URLs, so it works at `https://<user>.github.io/<repo>/` without any configuration.

## Layout

```
content/student-guide-content.md   the guide (source of truth)
content/sections/*.md              extra sections, added after the guide
content/resume-notes.json          notes shown beside the resume example
public/assets/                     files copied as-is into the site
src/template.html, styles.css, app.js
build.mjs                          Markdown -> dist/index.html (+ the --check mode)
dev.mjs                            local preview server
```
