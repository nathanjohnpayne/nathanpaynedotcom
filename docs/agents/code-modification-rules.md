# Code Modification Rules

### Design Tokens

#### Color

Plane colors are split into two *registers* (#499/#500). `:root` carries the
1921 register—the interior default for every page:

```
--ink:        #11100d        (near-black text)
--paper:      #ffffff        (white background)
--red:        #e8784a        (red plane, 1921 register)
--yellow:     #e3d477        (yellow plane, 1921 register)
--blue:       #2080ca        (blue plane, 1921 register)
--gray-plane: #dde1e5        (gray plane)
--rule:       var(--ink-18)  (divider/border—18% ink via the --ink-NN ramp, #466/#503)
--cream:      #f5f0e4        (light background)
--surface:    rgba(244, 239, 229, 0.96) (semi-transparent)
--grid-border: #1a1814       (separator color)
```

A `[data-palette="1930"]` block overrides the three primary planes with the
high-chroma 1930 register:

```
--red:       #da2418
--yellow:    #f0c800
--blue:      #0a5c9e
```

The opt-in is per page: `BaseLayout` accepts a `dataPalette?: '1930'` prop
and stamps `data-palette` on `<html>` and `<body>`. Only the homepage
(`src/pages/index.astro`) passes `dataPalette="1930"`; its build-time OG
card (`og-templates/home.astro`) passes the matching `palette="1930"` prop
to `OgCard.astro` so `home.png` renders in the same register (#504). All
other pages and OG cards stay on the 1921 `:root` default. Never hard-code
register hexes in page styles—reference the tokens so `data-palette`
controls what the plane tokens resolve to.

All cells transition to a warm parchment tone when opened.

#### Layout
```
--line:      9px        (grid line width, 6px on mobile)
--su:        0.42rem    (spacing unit)
```

#### Motion—Durations
```
--motion-fast:           130ms  (metadata, dividers)
--motion-hover:          170ms  (hover states)
--motion-plane:          460ms  (panel expand / grid morph; bumped from 280ms in #313 for a smoother row/column re-flow that reduces hover wobble at row-line boundaries)
--motion-settle:         60ms   (frames a --motion-plane transition runs past its nominal end; the JS morph's no-transitionend settle, #1049)
--motion-load:           300ms  (section entrance)
--pulse-initial-delay:   300ms  (delay before on-load pulse sequence fires; removed --motion-pulse in #306)
--pulse-interval:        370ms  (time between successive panel pulse starts)
--pulse-duration:        250ms  (per-panel brightness/saturation breath)
```

#### Motion—Easing
```
--ease-standard: cubic-bezier(0.4, 0.0, 0.2, 1)   (hovers, general interaction)
--ease-sharp:    cubic-bezier(0.2, 0.8, 0.2, 1)    (reserved; not used by panel/grid morph after #313 / #314)
--ease-linear:   linear                              (metadata, dividers)
```

#### Motion—Magnitude
```
--shift-small:   2px    (hover translation cap)
--shift-medium:  3px    (emphasis translation cap)
```

No scaling, rotation, or bounce is used anywhere in the system.

### Motion System Rules
All animation timing is governed by the motion tokens above. No hard-coded durations or easing functions are permitted.

| Tier | Duration | Easing | Applies to |
|------|----------|--------|------------|
| Metadata / dividers | `--motion-fast` (130ms) | `--ease-linear` | Labels, ribbons, meta text |
| Hover | `--motion-hover` (170ms) | `--ease-standard` | Social rows, icons, arrows, project links |
| Panel morph | `--motion-plane` (460ms) | `--ease-standard` | Mondrian grid transitions (bumped from 280ms / `--ease-sharp` in #313) |
| Settle on load | (superseded by panel-pulse, #305) |—| Was `--motion-plane` + `--ease-standard`; replaced by the on-load pulse below |
| Section load | `--motion-load` (300ms) | `--ease-standard` | Entrance animations |
| On-load pulse (delay) | `--pulse-initial-delay` (300ms) | n/a | Pause after label fade-in before sequence fires (#306) |
| On-load pulse (interval) | `--pulse-interval` (370ms) | n/a | Time between successive panel pulse starts |
| On-load pulse (per-panel) | `--pulse-duration` (250ms) | `--ease-out` | Per-panel brightness/saturation breath |

#### Scroll Guard
JavaScript adds `.is-scrolling` to `<body>` during active scroll (debounced at 100ms). CSS suspends hover transitions on interactive elements while this class is present, preventing scroll + hover easing conflicts.

#### Reduced Motion
`@media (prefers-reduced-motion: reduce)` sets `transition-duration: 0ms` and `animation-duration: 0ms` on all elements (`*`, `*::before`, `*::after`) universally.

### Framework Rules
**Astro is the framework.** Do not introduce additional frameworks, client-side runtimes, or bundlers without explicit discussion and a `plans/` entry. New npm dependencies require explicit discussion.

### Mermaid Accessibility

Every Mermaid diagram is authored with a short accessible title and a relational description. Inline fences use whitespace-separated `title="..." description="..."` metadata; sidebar Mermaid items use required `title` and `description` frontmatter fields. Describe the relationships or conclusion conveyed by the diagram, not merely its list of nodes. Missing metadata or adjacent attributes without a separator are build errors.

Both surfaces also take an **optional `caption`**, and it is a different kind of thing from the other two: `title` and `description` are hidden accessibility metadata, and the caption is visible text rendered as a `<figcaption>` under the diagram (#989). An empty `caption=""` is a build error. It is never folded into the accessible name or description; repeat it in `title=` or `description=` if a screen reader should hear it there too.

**Write a caption only when it adds information the diagram's title and the surrounding prose do not carry, or when the diagram's visual form would otherwise imply a materially different claim from the one the surrounding prose makes.** The second clause is narrow on purpose (#996): it licenses a *correction to a misreading the figure itself generates*, never a summary and never context that merely happens to be useful. "Someone might skim this" is not a reason: a figure is always read out of the flow, so that argument would admit every redundant caption and bar nothing.

The sentence above is the rule. The table illustrates how it applies and does not override it: a case that matches both a **No** row and a **Yes** row is a caption only if the material-misreading clause is genuinely met, because every corrective caption necessarily repeats something the prose also says.

| Case | Caption |
|---|---|
| Restates the title, the description, or an adjacent paragraph, and the figure asserts nothing beyond the prose | No |
| Useful context that already sits immediately above or below the figure | No |
| "A reader might meet the figure out of the flow" | No |
| The diagram's shape asserts something materially stronger or other than the prose claims | **Yes** |
| A qualification that governs how to read *this figure*, correcting a claim the figure's own form makes | **Yes** |

The two cases that produced this rule diverge under it, which is how you can tell it is doing work. `html-mockups-as-spec` sets a closed red cycle beside a green path that terminates in success—`A → B → C → A` against `D → E → F → G`—while the post says the attempts were sequential and establish no measured property. The asymmetry is the point: a futile loop next to a path that arrives asserts a controlled result more strongly than two like-shaped loops would, so that caption corrects an inference the figure's own geometry creates, and it stays. Because the correction has to reach the reader who *focuses* the diagram as well as the one who reads past it, the same qualification is repeated in that fence's `description=`. `six-prs-one-bug-agent-failure-modes` had a caption that, once a causal error in it was fixed, said exactly what the paragraph above it said, and the diagram made no contradictory claim of its own; that one was cut and stays cut.

This is a judgement, not a check. Nothing in CI can ask whether a diagram's shape overstates its prose, so the rule lives here and is applied in review, which is where both of its founding cases were in fact caught.

**A figure number is not a caption, and this rule does not govern it.** Every article diagram carries a generated `Figure N` label whether or not it has a caption (#998, `specs/figure-numbering.md`). Do not write a caption to give a diagram a number, and do not read a numbered diagram as one that needs one.

Every explicit Mermaid node fill and label color uses three- or six-digit hex colors whose WCAG contrast ratio is at least 4.5:1. Tests measure the rendered SVG rather than parsing Mermaid source syntax.

Mermaid is supported in blog posts under `src/content/blog/**/*.md` and in project pages under `src/content/projects/**/*.{md,mdx}` (#753). The globally registered metadata adapter rejects Mermaid fences in every other content collection and Markdown page. Adding a third collection means extending three things together, not one: the adapter's allow-list, the rendered-contrast sweep in `tests/mermaid-contrast.test.js`, and the route list in `tests/responsive/mermaid-accessibility.spec.ts`. A collection allowed in the adapter but absent from the other two ships diagrams nothing checks.

### Credential Hygiene
- This repo should not contain API keys, service-account JSON, or ADC credentials. Public client identifiers (GA Measurement ID, Logo.dev publishable token, PostHog `phc_`) are public-by-design but still env-injected via `.env.tpl`/`op inject` and never hardcoded; anything that can read or manage data is a secret and likewise never committed.
- Deploy auth is keyless and 1Password-backed: `op-firebase-deploy` creates short-lived impersonated credentials from `op://Private/c2v6emkwppjzjjaq2bdqk3wnlm/credential`, another explicit `GOOGLE_APPLICATION_CREDENTIALS` file, or CI-provided external-account credentials.
- The 1Password-first deploy-auth model is a deliberate repository invariant. Do not switch this repo back to ADC-first, routine browser-login, `firebase login`, or long-lived deploy-key auth without explicit human approval.
- Routine deploys and `gcloud` work should not require browser login once the shared 1Password source credential exists. If that credential itself needs rotation, refresh it once and update the 1Password item. If impersonation bindings drift, rerun `op-firebase-setup nathanpaynedotcom`.
- If you add Firebase or third-party API keys later, keep them in ignored config files, not in source.

### Typography
- **Headings / labels:** Cormorant Garamond (serif), weights 400–700, italic 400 and 600.
- **Body / UI:** Inter (sans-serif), weights 400–700.
- Both are self-hosted (#1250). The `@font-face` rules are at the top of `src/styles/global.css` and point at one static woff2 per family, style and weight in `public/fonts/site/`. Nothing on a page contacts Google Fonts, and no rule uses `local()`.
- Do not change typefaces or add new font loads without explicit discussion. A new weight or style needs a new file (regenerate with the script below) and a matching `@font-face` rule; the faces test in `tests/self-hosted-fonts.test.js` fails until both exist.

**Why the fonts are bundled.** The résumé PDF and the OG cards are rendered by Chromium during `astro build`, and CI renders on Linux while a local build renders on macOS. With the fonts coming from Google Fonts, the two PDFs differed (about six lines wrapped differently, 11–14% of pixels per page differed at 150 dpi). Three causes, each with a fix:

1. **Google serves a different variable-font file by user agent.** The Linux file carries a `prep` hinting program and the macOS file does not, so the typeface depended on the machine that ran the build. The fix is a committed file.
2. **Skia names a variable font's instance from the platform's font scaler.** The same file embedded as `CormorantGaramond-Light` (Linux) and `CormorantGaramond-SemiBold` (macOS), and as Type 3 fonts either way. Static instances carry their own PostScript names and embed as real TrueType, so `pdffonts` agrees across platforms.
3. **Google's Latin subsets leave out U+2192 (`→`) and U+2190 (`←`).** Those glyphs fell through to a system face, DejaVu Sans on Linux and SF on macOS. The bundled files carry U+2190–2193.

A fourth cause is not about fonts at all. Headless Chromium on Linux hints glyph advances, which rounds each one to a whole pixel, and macOS does not. `BUILD_CHROMIUM_ARGS` in `src/lib/build-chromium.mjs` launches the build's Chromium with `--font-render-hinting=none` so both platforms lay text out from the unhinted advances in the font file. That is the largest single contributor to the line-break differences: on one `dist/` rendered on both platforms the PDF text differed on 38 lines without the flag and 8 with it, and on 4 once the bundled fonts replaced Google's. Those 4 are one paragraph line that sits within 0.2px of the margin: the same text measures 701.17px on macOS and 700.95px on Linux, and that is enough to flip the one break. The cause is font-size rounding, not the fonts: Blink floors a font size to 0.01px and FreeType on Linux floors that to 1/64px, so the 9.5pt body is 12.6600px on macOS and 12.6563px on Linux, and every Linux line is 0.03% narrower. No Chromium flag removes it; only sizes on a 0.25px step are exact on both, and moving the body to one reflows 36 to 63 lines. A sub-pixel text-area inset can hide the one line, but its working window is about 0.02px and tuned to the current copy, so it was not adopted (#1250): production builds only on Linux (#1104), and the remaining difference affects local macOS previews only.

**Provenance and license.** Both families are SIL Open Font License 1.1, with the license text in `public/fonts/OFL-Cormorant-Garamond.txt` and `public/fonts/OFL-Inter.txt`. The sources are the variable fonts in the `google/fonts` repository at commit `51303ca9e8ac9dcea7b12d307ba568fd0e6fcfca` (`ofl/cormorantgaramond/CormorantGaramond[wght].ttf`, `ofl/cormorantgaramond/CormorantGaramond-Italic[wght].ttf`, `ofl/inter/Inter[opsz,wght].ttf`), which is what the Google Fonts API serves: Cormorant Garamond 4.001 (upstream `CatharsisFonts/Cormorant` at `6d210fd`) and Inter 4.001. `scripts/fonts/build-site-fonts.py` pins that commit and the SHA-256 of each source, cuts a static instance per face (Inter at `opsz` 14, the default the API serves), subsets it to Google's Latin range plus the arrows, and writes woff2. Run `python3 scripts/fonts/build-site-fonts.py --fetch` after `pip install fonttools brotli`; the output is byte-for-byte reproducible. Against the files Google served, advances are identical and outlines differ by under one font unit.

**What the bundle does not cover.** `✗` (U+2717), `─` (U+2500) and emoji appear in a handful of blog and project pages, and neither family has them, so they still use the system face. The résumé uses none of them; `tests/self-hosted-fonts.test.js` fails if its PDF embeds any face that is not Cormorant Garamond or Inter.

**OG cards** keep their own variable woff2 files in `public/fonts/og/` (byte-identical on every platform). Their remaining CI-versus-macOS difference is rasterization: glyph shapes and layout match, and about 0.3% of pixels differ by more than a quarter of the channel range, along the glyph edges.

**Mermaid diagrams** are measured in a separate Chromium that never loads the site's CSS, so `Inter, sans-serif` resolves to Helvetica on macOS and Liberation Sans on Linux. Those are metric-compatible, which is why node widths differ by at most a fraction of a pixel; the site paints the labels in Inter, which is wider (#746). Loading Inter into that page would resize every diagram, so it is a design decision rather than part of #1250.

---

## Project Conventions

### Stack

Astro (static site generator) with vanilla CSS and minimal client-side JavaScript. Build outputs to `dist/`, deployed to Firebase Hosting.

### Files

All source lives in `src/`:
- **Pages:** `src/pages/` (Astro routing—each `.astro` file becomes a route)
- **Layouts:** `src/layouts/` (BaseLayout, BlogPost, ProjectLayout, OgCard)
- **Content:** `src/content/blog/**/*.md` (Markdown blog posts with Zod-validated frontmatter)
- **Styles:** `src/styles/global.css` (single global stylesheet)
- **Plugins:** `src/plugins/` (Remark and Rehype processors for markdown)
- **Integrations:** `src/integrations/` (build-time OG image generation)

Static assets (favicons, robots.txt, fonts) live in `public/` and are copied verbatim to `dist/`.

### CSS

- Design tokens in `:root`—always use or extend them.
- **Selector naming:** loose BEM (block / `__element` / `--modifier`) with `.is-*` state classes; the canonical convention block, including the `p-`/`s-`/`e-`/`og-` prefix glossary, lives at the top of `src/styles/global.css` (#473).
- **Motion system:** All durations use `--motion-fast` / `--motion-hover` / `--motion-plane` / `--motion-settle` / `--motion-load`. All easing uses `--ease-standard` / `--ease-sharp` / `--ease-linear`. Translation magnitude uses `--shift-small` / `--shift-medium`. No hard-coded `ms` values or bare `ease` keywords.
- Homepage panel states are driven by `data-focus` attribute on the grid container. CSS defines `grid-template-columns` + `grid-template-rows` for each `data-focus` value.
- Fluid sizing via `clamp()`; no fixed-breakpoint font overrides.
- Homepage stack breakpoint at `@media (max-width: 1023px), (max-height: 839px)` (tokens: `--bp-stack: 1024px`, `--bp-stack-height: 840px`): the square is `min(95vw, 95vh, --mondrian-max-width)`, so a short window shrinks it as a narrow one does (#992). The height floor is where the composition stops holding with a panel open (Community overflows its own panel below 824px tall; About and Projects scroll inside their capped tracks, #1044), NOT a mirror of the width floor—a 1024px height floor sent nearly every desktop browser window to the stack in production. Never raise it without `tests/desktop-composition.test.js` passing at real desktop viewports. See #313 / #314 for the move from the prior 920px and the wide-viewport `--mondrian-max-width: 1280px` cap. A stack reached via the height axis on a viewport wider than 1024px is capped at `--bp-stack` and centered.
- Respect `prefers-reduced-motion: reduce`—universal `*` selector zeroes all transition/animation durations.
- Use `:focus-visible` (not `:focus`) for keyboard outlines.

### Astro Pages

- Semantic elements (`<main>`, `<section>`, `<article>`).
- ARIA: `role="region"` + `aria-label` on panels; `aria-hidden="true"` on decorative blocks.
- External links: `target="_blank" rel="noopener"`.
- Inline SVG for icons—no icon fonts or sprite sheets.

### Markdown / Content Collections

- Page copy lives in `src/content/site-copy/**/*.md`, and a template reads it with `getSiteCopy('<id>')` from `src/lib/site-copy.ts`; never type a page's description, social line, share-card text or cross-page introduction into a template (#1166). Each entry has its own strict schema in `src/lib/site-copy-schema.ts`, every field is required and non-empty, and a missing entry or field fails the build. `siteCopy/blog` supplies the publication name (the `/blog/` heading, RSS channel title, every page's feed-discovery link title and the résumé Writing proposition), the `/blog/` description shared by the page and its OG card, `feedDescription` for the RSS channel, `homepageWritingDescription` and the résumé's `resumeDescription`. `siteCopy/projects` supplies the `/projects/` meta description, whose `{count}` placeholder the page fills with the derived published count, the `ogDescription` the page and its share card share, and the homepage and résumé introductions. `siteCopy/home` supplies the homepage description (meta, og, twitter, WebSite and ProfilePage) plus two named variants: `personDescription` for the Person node and `shareImageDescription` for the card, which cannot fit the full description. `siteCopy/resume` supplies one `description` for the résumé's metadata, ProfilePage and share card. A template that retypes a sentence owned here fails `tests/content-owners.test.js`.
- Profile facts live in `src/content/myself/nathan-payne.md` (#1166): `title` is the Person `jobTitle`, `address` feeds the résumé header and metadata panel, both Person nodes and the shared footer's city, `blog` is the résumé Writing link text, and `availability.long` / `availability.short` are the résumé's Availability row and CTA lede. The homepage NOW paragraph keeps availability in its own prose, and the homepage build fails unless it contains `availability.long` verbatim. The Person `alumniOf` list is built by `src/lib/person-json-ld.ts` from `education` and from each `experience` entry's optional `alumniOrganization`, so both pages emit the same list. An `experience` entry's optional `metaNote` is a trailing item on its résumé meta line, after the year range (BAMTech's `acquired by Disney 2017`); like the body it is canonical text, so add one only where the canonical résumé's meta line carries it. The résumé's sidebar highlight cards are each an `experience` entry's named `highlights` field, selected by entry id and key in `src/pages/resume.astro`. A selected essay on the résumé shows its post's `title`, or `resumeTitle` where the list deliberately shortens it.
- An `experience` entry's body is the canonical résumé text, verbatim; anything web-only goes in frontmatter. The optional `press` array (#1595) is `{ outlet, title, url, year? }` per article, with `url` on `https://`, and renders as the screen-only "In the press" row under that entry on `/resume/`. `.resume-press` is in the `@media print` hide list, so nothing in it may be relied on to reach paper or `Nathan-Payne-Resume.pdf`; the contract is `specs/resume.md` § Press row.
- Blog posts use Astro Content Collections with a Zod schema defined in `src/content.config.ts`.
- Blog frontmatter includes: `title`, `seoTitle` (optional), `shortTitle` (optional), `description`, `seoDescription` (optional), `category` (required enum), `featured` (defaults to `false`), `homepageRank` (optional, 1–5, unique; places the post in the homepage Writing list, where the fifth entry is hidden in desktop windows too small to fit it), `resumeTitle` (optional; the résumé Selected essays title, a trim of `title`), `author` (defaults to `Nathan Payne`, and tests require that value), `date`, `tags`, `image`, `draft` (defaults to `false`), `keyTakeaways` (2–4 required on every published post by `tests/blog-takeaways-cta.test.js`), `pullquotes`, `sidebar`, `aiUse` (required; see below).
- A blog post's `description` does two jobs: it is the `/blog/` index card and the article deck under the title, so it must help a reader choose the post *and* orient a reader who already opened it (#1084). Aim for two or three sentences near 240–285 characters; that is a guide for an even index, not a quota, so do not pad a strong short one. Open on the concrete situation and name the stakes. For a product-judgment post, name the decision it turns on (ownership, scope) rather than teasing it: reveal the question, let the article earn the answer. Not every card should be a cliffhanger. Every fact in it must trace to the post's body, takeaways or pull quotes; it is a claim surface under `docs/agents/blog-revision-process.md` like any other. `seoDescription` is the separate search snippet, and tests pin some of them verbatim.
- Project frontmatter carries four description fields and they are not interchangeable. `description` is the detail-page hero deck and the meta description. `cardDescription` (optional) is the card line on both `/projects/` and the homepage Projects panel, and falls back to `description` when absent—it exists because one field cannot serve both a hero paragraph and a card in a seven-up grid, and sharing it made every hero edit a card edit (#751). The homepage reads it from frontmatter (#1085); never type a project sentence into `src/pages/index.astro`. `seoDescription` (optional) is the search snippet, for when the hero deck is longer than a snippet should be. `ogDescription` (optional) is the social card's line, for when `description` is too long for the 1200×630 card: the build fails on a line over 180 characters or a card that does not fit once rendered, and the fix is a shorter `ogDescription`, not a hand-written OG template (#1089). A card line should give one reason to open the page—a decision, a constraint, an outcome—not a feature list or a stack summary; `stack` already carries the technology roster.
- `githubUrl` and `liveUrl` are both **optional**, and omitting one suppresses its CTA rather than rendering a link that fails. Omit `liveUrl` on a project with nothing deployed; omit `githubUrl` when the repository is **private**, where a published link returns GitHub's 404 to every reader but the owner. A project that sets `heroRefresh: 'github-social'` must still supply `githubUrl` — the schema rejects that pairing, because the refresh reads that URL and would otherwise leave the hero silently stale (#874).
- The live CTA's label is `liveLabel`, optional, defaulting to "View Live Product". Override it only when the link does not open the product—Device Source of Truth is `ARCHIVED` and its live link reaches a synthetic-data demo, so it says "View Demo" and the two states stop looking contradictory. The schema rejects `liveLabel` without `liveUrl`.
- **Lifecycle state renders as a mark plus the word, and the mapping lives in one module.** `src/lib/lifecycle-marker.ts` maps the `status` enum to a `.state-marker--*` modifier; the homepage Builds row, the `/projects/` card kicker, the detail page's STATUS cell, and the résumé's Projects kicker (`src/components/resume/ProjectsSection.astro`, #944) all import `stateMarkerClass()` from it. That list is pinned in `tests/lifecycle-marker.test.js`, which fails if a named surface stops importing the module — so adding a fifth surface means adding it there too, and this sentence cannot quietly go stale the way it did when the résumé became the fourth. Do not re-declare the mapping in a page—`tests/lifecycle-marker.test.js` fails a second copy under `src/`. On a detail page the mark belongs to the STATUS cell and nowhere else: not beside the `h1`, not in the breadcrumb, not on the CTA. On the résumé it belongs to the Projects section and nowhere else — not to employment history, skills, education, certifications, or writing; the vocabulary means product/project lifecycle state and keeps that precision only by not spreading (specs/resume.md § Projects). `.state-marker` is `em`-sized so it tracks its label; do not give a surface its own size override, and do not give one its own print override either — the `print-color-adjust: exact` that keeps the four marks distinguishable on paper belongs to `.state-marker::before` unqualified, because three of the four marks are backgrounds and Chrome prints with "Background graphics" off by default. It was scoped to `.resume-canvas` from #944 until #950, which is exactly how the other three surfaces came to print one shape for four states. See specs/project-pages.md § Lifecycle marker.
- Every résumé project entry (`src/content/resume/projects/<slug>.md`) carries a required `claimsReviewed: { caseStudy, resume, date }` stamp: the SHA-256 of the case study file that declares that `slug` with its top-level `aiUse` frontmatter block removed (the `aiUse:` key line and the lines nested under it, nothing else; `caseStudyClaimsHash` in `src/lib/claims-review-stamp.mjs`, #1514), the SHA-256 of the entry's trimmed Markdown body, and the review date, all quoted. `tests/resume-claims-review.test.js` fails when either side changes, and its message gives the remedy and the replacement stamp. Never refresh a stamp without the review it records: the canonical résumé is re-read against the case study and revised first, and the site entry is copied from it verbatim. Editing a case study therefore fails this check by design, except an edit confined to its `aiUse` block: the disclosure makes no project claim, so adding or changing it never calls for a claims review or a `claimsReviewed` restamp. See specs/resume.md § Claims review.
- Every blog post and case study must carry `aiUse: { statement, reviewed: { content, date } }`, the AI-use disclosure (#1492, epic #1490). `statement` says what agents did and what the owner did, for the text as it stands now. `reviewed.content` is the SHA-256 of the entry's reader-facing content and its statement when the statement was last confirmed: canonical JSON of the trimmed body, every frontmatter field except `aiUse` and the non-prose fields in `AI_USE_NON_PROSE_FIELDS`, and the trimmed `aiUse.statement` (`src/lib/ai-use-stamp.mjs`, the one definition of both; #1510 added the statement). `aiUse.reviewed` is not hashed, since it holds the stamp. The shape is `aiUseSchema` in `src/lib/content-stamp-schema.ts`, strict at both levels, with `content` and `date` quoted. `tests/ai-use-stamp.test.js` fails any entry whose text changed since its stamp and prints the remedy: confirm the statement still describes the text, then re-stamp with the hash from `npm run --silent ai-use:hash -- <entry path>`. Any prose edit, including one in frontmatter, and any edit to the statement fails that check by design; changing a field on the exclusion list or `aiUse.reviewed` does not. The field is required, with no default, on both collections and on drafts too (#1498): an entry without it fails the build, and the render test checks every non-draft entry.
- Project frontmatter may carry an optional `screenshotSecondary: { src, alt, width, height }` to render a second capture beside `screenshotSrc`. All four keys are required when the field is present—`alt` because the companion has no title-derived fallback, `width`/`height` because it is lazy-loaded below the primary on phones and would otherwise shift the page in. See specs/project-pages.md § Paired screenshots.
- Project posts declare a semantic `accent` token (`red`, `yellow`, `paper`, `blue`, `black`), but do not choose it freely: the accent is `RAMP[order % 5]` along the fixed ramp red → yellow → paper → blue → black, enforced by `tests/project-pages.test.js`. See specs/project-pages.md § Accent ramp. Do not add raw project palette hex fields such as `accentColor`, `gradientFrom`, or `gradientTo`; CSS derives those colors from `data-accent`.
- Project frontmatter `muxPlaybackId` (optional) must be alphanumeric after trimming—`/^[A-Za-z0-9]+$/`, defined once in `scripts/lib/mux-playback-id.mjs` and imported by both `src/content.config.ts` and `scripts/refresh-mux-gifs.mjs`. The ID is interpolated into `stream.mux.com` / `image.mux.com` URLs, so a slash, dot segment, query or fragment character would change which URL is requested. The prebuild refresher writes its GIF only through `containedJoin` (#456), so `screenshotSrc` cannot resolve outside `public/`. Change the pattern in that one module, never in either consumer. See specs/project-pages.md § What happens automatically.
- Project frontmatter may carry an optional `screenshotDarkSurface: boolean` when the hero art itself (not the project's accent) needs a dark figure surface to be legible—Matchline's white-fill wordmark SVG is the only current case. This is an artwork property, not an accent property: `accent` is derived from `order` and can move on a reorder, so the dark treatment must not be re-coupled to it (#784). See specs/project-pages.md § Dark screenshot surface.
- Project frontmatter may carry three optional case-study arrays, each defaulting to `[]`: `decisions` (`title`, `context`, `rationale`, `evidence`, `status`, plus optional `lens`, `chosen`, `cost` and `rejected`), `constraints` (`value`, `label`), and `learnings` (`expected`, `observed`, `response`). `status` is one of `validated`, `mixed`, `revised`, `pending`, and those four are **peers**—`validated` must not be styled as success, nor the other three as errors. `evidence` is required for every status except `pending`. Since #883 a `pending` record may omit it when the page states the validation boundary once for the whole set; when present it carries that boundary rather than an outcome, and it must never restate `rationale`. The semantic contract that keeps seven pages classifying the same situation the same way lives in specs/project-pages.md § Decisions, constraints, and learnings; read it before authoring a record. Authoring `chosen` switches the record to the assertion anatomy and obliges `cost`—`tests/content-schema.test.js` fails a record that declares one without the other, and a record on the original shape still owes `rejected`.
- **The `projects` collection is the only one whose glob accepts `.mdx`** (`**/*.{md,mdx}`). A project needs `.mdx` only when its body places `DecisionLedger`, `ConstraintStrip`, or `LearningLedger` between prose sections, which a single `<slot />` cannot do; plain `.md` remains the default and stays valid.
- **Inside an `.mdx` body, read these fields as `props.X`, never `frontmatter.X`.** `frontmatter` is the raw YAML that Zod has not validated, so `.optional().default([])` does not apply on that path and an absent key reads as `undefined`. `src/pages/projects/[slug].astro` forwards the validated values on `<Content />`; a bare identifier throws a `ReferenceError`. Evidence: plans/759/component-placement-decision.md.
- `rehype-mermaid` renders supported ` ```mermaid ` code blocks to static inline SVG during the Markdown build. A small adapter preserves required accessible metadata and rejects fences outside `src/content/blog/**/*.md` and `src/content/projects/**/*.{md,mdx}`; it does not parse Mermaid grammar. Sidebar items use the same maintained renderer. No Mermaid runtime ships to visitors.
- `rehype-figure-captions.mjs` wraps standalone images in `<figure>` with a `<figcaption>` from the alt text and sets `width`/`height` from its static dimension map (a new in-body image needs an entry there). `rehype-figure-numbers.mjs` then numbers images and body Mermaid diagrams in one document-order sequence.

### Build & Dev

- **Dev server:** `npm run dev` (Astro dev server with HMR)
- **Build:** `npm run build` (outputs to `dist/`)
- **Tests:** `npm run test` (builds, then runs Vitest); `npm run test:e2e` (Playwright)
- **Deploy:** `scripts/deploy-artifact.sh --sha <full main SHA>` (dry run first), which deploys the attested CI build through `op-firebase-deploy` and purges Cloudflare. Never run `firebase deploy` or `op-firebase-deploy` directly. See `docs/agents/deployment-process.md`.

---
