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
```

Requires Node 20 or newer.

## Edit the guide

**`content/student-guide-content.md` is the single source of truth.** Edit the words there and the page follows;
nothing in `build.mjs` rewrites the content, it only decides how each piece looks.

| In the Markdown | On the page |
| --- | --- |
| `## Section 3: Internships` | A numbered section (shows in the contents list) |
| `### Why internships matter` | A collapsible card inside that section |
| `*Tip:* ...` / `*Note:* ...` | A tip / note callout |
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
