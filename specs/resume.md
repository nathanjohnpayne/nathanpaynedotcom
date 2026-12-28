---
spec_id: resume
title: Resume Page
---

# Resume Page

Specification for the `/resume` route—Nathan Payne's resume rendered as
native content from this repo's content collections and small section
components, laid out in the **blog post reading format**: the Mondrian
"composition with margins" canvas from `src/layouts/BlogPost.astro` (accent
margin ▏ content column ▏ sticky sidebar with a metadata panel + in-page
ToC), implemented via parallel `.resume-canvas-*` classes. Not the homepage
interactive grid. See issues #394 (initial build) and #402 (blog-layout
restyle).

The paired smoke test is `tests/resume.test.js`. This spec is the contract;
the test verifies the structural invariants below against the built
`dist/resume/index.html` and the emitted stylesheet.

---

## Data source—content collections

The page is driven entirely by collections defined inline in
`src/content.config.ts` using the `glob()` loader (the same Astro 7 API as
`blog`/`projects`/`bio`). A resume edit is therefore a one-file change. The
collections are:

| Collection | Dir | Shape | Notes |
|---|---|---|---|
| `myself` | `src/content/myself/` | single `.md` entry | Header fields + the summary in the body (two short paragraphs, verbatim from the canonical; see § Content fidelity). **No `phone`**—email-only. Also the profile the rest of the site reads (#1166): `title` is the Person `jobTitle`, the structured `address` feeds the header location, the metadata panel, the Person `address` and the shared footer's city, `blog` is the Writing link text, and `availability.long` / `availability.short` are the Availability row and the CTA lede. |
| `skills` | `src/content/skills/` | one `.yaml` per category | `{ label, priority, skills[] }`. Four categories, the canonical's four rows in its order: Product & Platform, Analytics & Operations, AI-Augmented Development, Technical. A fifth, Domains, was removed in December 2026 when the canonical dropped that row (§ Content fidelity); the metadata panel's topic pills in `src/pages/resume.astro` are a separate, site-only list and were not changed. |
| `experience` | `src/content/experience/` | one `.md` per role | Six entries. Bullets / paragraph in the body. Optional `press`, the articles behind the entry's screen-only "In the press" row—see *Press row* below. Optional `compact: true`—see *Experience density* below. Optional `metaNote`, a trailing item on the meta line after the year range (BAMTech's `acquired by Disney 2017`). Optional `highlights`, named sidebar cards (see *Content fidelity*), and `alumniOrganization`, the organization the Person `alumniOf` list names for the role (#1166). |
| `education` | `src/content/education/` | one `.md` | One entry (George Mason). |
| `certifications` | `src/content/certifications/` | one `.md` per cert | Two entries. |
| `resumeProjects` | `src/content/resume/projects/` | one `.md` per project | Seven entries. **Distinct from `projects`** (reserved for `/projects`). Each carries a required `claimsReviewed` stamp—see *Claims review*. |
| `awards` (future) | `src/content/awards/` | one `.md`/`.yaml` per award | Dormant scaffold; deliberately not registered until the first entry exists, so an empty loader cannot pollute build logs (#654). |

The `resumeProjects` collection must remain separate from the existing
`projects` collection; the two have different schemas and surfaces.

## Route & composition

- Mounted at `src/pages/resume.astro`; served at `/resume/`
  (`format: 'directory'`).
- The page is a `.resume-canvas` Mondrian grid with these cells:
  - **Left accent margin** (`.resume-canvas-margin--header|body|footer`,
    `aria-hidden`)—the red / yellow→ink→paper→blue Mondrian stripe.
  - **Header** (`.resume-canvas-header`)—breadcrumbs (`Nathan Payne /
    Résumé`), the name (`<h1>`), the title, and the **contact line**
    (location · email · website · LinkedIn · GitHub, composed from the
    `myself` handles, each prefixed by a small decorative icon—`ContactIcon.astro`, brand glyphs + Lucide mail/globe/map-pin/download/
    calendar). **No Bluesky** on the resume (it remains on the homepage). The
    contact stays in the header so it prints. Below the contact block sits the
    **action row** (`.resume-actions`, screen-only—hidden in `@media print`,
    which is also what the PDF is rendered from, so none of it reaches the
    file). Three `.resume-action` affordances, in order: **Download PDF**
    (`.resume-download`, the build-generated PDF—see *Downloadable PDF*
    below), **Get in touch** (`mailto:`), and **Book time**
    (`/book/`, the site's booking page, which hands off to Cal.com—#703;
    specs/book-page.md).
    Both new links are plain hrefs in the static HTML, deliberately unlike the
    base64-assembled mailto on the homepage and in blog posts: the contact
    line above already ships the address as visible text (a CV contact block
    has to print), so obfuscating a button on the same page would buy nothing
    and would cost the JS-disabled case. Booking carries no address to harvest
    and is spam-hardened on the Cal.com side (#620).
  - The header `title` is a **single role title**—"Senior Platform Product
    Manager"—matching the `jobTitle` in the page's `Person` JSON-LD. The
    domain facets it used to carry (partner ecosystems, streaming
    infrastructure, AI-augmented development) live in **Skills**, which
    already names all three. See #617.
  - **Metadata panel** (`.resume-canvas-meta`, top-right, screen-only)—a `<dl>`: Location, Availability, Focus, and a few Topic pills. Location and Availability come from `myself` (`address`, `availability.long`); the long availability statement is also the one the homepage NOW paragraph must contain verbatim, so the two surfaces cannot state different terms (#1166).
  - **Content column** (`.resume-canvas-content`)—the section components,
    closed by the **availability CTA** (`.resume-cta`, screen-only) described
    below.
  - **Sidebar** (`.resume-canvas-sidebar`, sticky, screen-only)—an "In this résumé" in-page ToC (`.resume-canvas-toc-list`) + several (≈5) `.resume-highlight` metric cards, accents cycling red/yellow/blue. Each card is a named `highlights` field on the `experience` entry it condenses; `src/pages/resume.astro` owns only which cards show and their order, selecting them by entry id and key, and fails the build on a missing one (#1166).
  - **Footer** (the shared `Footer` component, `variant="canvas"`, class `site-footer--resume`)—attribution + nav.
- Sections compose in this order: **Summary, Skills, Experience,
  Education, Certifications, Projects, Writing.**
  - `AwardsSection` is a dormant future scaffold. When the first award entry lands, restore its collection schema and add Awards after Writing; until then no empty collection is registered (#654).
  - There is **no References section.**
- Collection bodies (summary, experience, projects) render via `render()`
  from `astro:content`.
- **Writing** is a compact inline section (no collection of its own) linking the blog and a few selected essays. Its proposition and introduction are the `title` and `resumeDescription` in `src/content/site-copy/blog.md`, its link text is `myself.blog`, and each essay shows its post's `title`, or the post's `resumeTitle` where the list deliberately shortens it ("The HTML Mock-up Is the Spec"). The component owns only which essays appear and in what order (#1166).
- The content column closes with the **availability CTA** (`.resume-cta`,
  #702): a lede (`myself.availability.short`, "Open to senior product/platform roles.") followed by two
  `·`-separated arrow links—**Get in touch** and **Book time**. A
  `::before` hairline rules it off from the Writing section above on the same
  rhythm as a `.resume-section` divider (2.1rem above the rule, 1.6rem below),
  flush with those dividers at both ends, so the card reads as closing the
  page rather than hanging off the essay list. It must be a pseudo-element:
  the card's own `border` draws its box, so a `border-top` would thicken that
  edge instead of ruling off the space above it. It takes its shape from the
  end-of-post block in `src/layouts/BlogPost.astro` (`.blog-cta`, #622)
  **minus that block's Résumé link**, since the reader is already on the
  résumé. The two ledes diverged in #969: the blog block now carries a
  byline, because an availability line directly after an essay reframes the
  author from someone with something to say into someone looking for work.
  On the résumé the reader came for exactly that fact, so the lede stays. It
  is a sibling of the sections, not a section: no `id`, no ToC entry, and it
  is screen-only. The parallel `.resume-cta` namespace is
  deliberate—see *Styling* below; the resume must not move when the blog
  layout does.
- **Projects and Writing share one section grammar** (#947), and it is the reason both open the way they do:

  > section heading → proposition + canonical URL → description → selected-items label → the items

  Projects: the `/projects/` headline, `nathanpayne.com/projects →`, the domains-and-method intro, **Selected projects:**, the entries. Writing: **The AI-Augmented PM**, `nathanpayne.com/blog →`, the blurb, **Selected essays:**, the essay list. Classes are paired per part (`.resume-projects__lead` / `.resume-writing__lead`, and likewise `__desc` and `__label`), following how the two sections were already styled rather than introducing a shared name. `tests/resume.test.js` asserts the grammar structurally on both sections—same parts, same order—separately from either section's copy.

  **The separator between proposition and URL is the one part they deliberately do not share.** Writing's proposition is a plain noun phrase, so a closed em dash makes the URL an interruptive continuation of it: **The AI-Augmented PM—**nathanpayne.com/blog →. The Projects proposition already contains an em dash, and a second one in the same line stops marking a break and starts reading as a typo, so it takes the site's own `·` separator instead: **Products—and the decisions behind them** · nathanpayne.com/projects →. CMOS consistency is using a mark for its function, not forcing one mark into two structurally different sentences—and the test asserts each form on its own section rather than a single shared rule.

  **The proposition slot holds the claim, not the label.** Projects previously put **Selected Projects** there, which is why it had no label row and said nothing about itself. The proposition is now the `/projects/` page's own `<h1>`, imported from `src/lib/section-propositions.ts` and used by both surfaces, so the résumé says about that page exactly what the page says about itself and a copy edit to one cannot silently leave the other behind. Writing's proposition is not a headline: `/blog/` is a destination rather than an index with a headline to quote, and "The AI-Augmented PM" is the publication's name. It comes from `src/content/site-copy/blog.md`, the same `title` the `/blog/` page, the RSS channel and every page's feed-discovery link use, so renaming the publication is one edit (#1166). The Projects introduction is likewise the `resumeDescription` in `src/content/site-copy/projects.md`, beside the homepage's introduction to the same page.

  The Projects tag read **Built with Agents** until the portfolio work subordinated the implementation method to the product across `/projects/` and the homepage; the retired framing, and the retired "systems design exercise—from first commit to deploy" intro, are both pinned as negative assertions in `tests/resume.test.js` so they cannot return. That intro was also specifically wrong for a project that never launched.

  **In print both sections shed their link-driven parts.** Writing collapses to its lead line entirely—blurb, label, and essay list—because the links are dead on paper. Projects keeps its entries and drops the blurb, the label, and **the per-entry destination row**: `Case study → · Live ↗ · GitHub ↗` says nothing without its URLs, and printing all fourteen cost about ten lines and a fourth page. Paper keeps five routes regardless—nathanpayne.com, `/projects`, `/blog`, the GitHub profile and the LinkedIn handle, all in the contact line and the section leads—so every project stays two addresses away rather than one, and the file stays three pages (54/46/38 lines when #947 measured it; 52/51/50 since the canonical sync in #1237, see § Print). `tests/resume.test.js` asserts the row is hidden AND that those routes survive, so the rule cannot degrade into a silent deletion of every path to the work.
- **Each Projects entry opens with its lifecycle status** as a kicker (`.resume-entry__status`) above the `<h3>`—uppercase `SHIPPED`, `ARCHIVED`, `PAUSED`, `EXPERIMENT`, or `IN DEVELOPMENT`, carrying the `.state-marker` geometry the homepage, `/projects/`, and the detail page's STATUS cell use (#944). **Five states, four marks:** `PAUSED` and `IN DEVELOPMENT` deliberately share the bare outline, because neither is running yet and the distinction between them is not one a mark should carry—see `src/lib/lifecycle-marker.ts`, which keeps both as named hooks so the emitted class still says which state produced the outline. Nothing on this page is `PAUSED` today; the résumé renders whatever the collection holds and does not narrow the enum. Every entry carries one, including the four that say `SHIPPED`: consistent entry anatomy beats avoiding apparent redundancy, which is the call #285 already made for the index cards.

  The word must stay real text. The mark is a `::before` box and contributes no characters, so `SHIPPED` and `ARCHIVED` survive copy/paste, screen readers, PDF text extraction, and ATS parsing exactly as they did before the mark existed. **This is the whole of the constraint, and an earlier revision of this spec mistook it for a wider one:** it forbade the geometry outright, on the grounds that a PDF-bound, ATS-parsed section should not extend the visual language. Portability was never at odds with the mark, only with replacing the word by one—and #925 had since turned on `printBackground: true`, so CSS-painted marks reach the generated file at all.

  **Above the name, not after it, and the reason is measurement rather than taste.** "Device Source of Truth—Partner Device Intelligence Platform" fills 549 of the content column's 632px unaided, so a trailing status wraps to a line of its own at every viewport width—a stray `ARCHIVED` hanging under a heading. A kicker cannot be pushed onto a second line, and it returns the full measure to the project name. It also matches the `/projects/` card, where `.project-status` already sits over `.post-title`.

  **Subordinate by type, not by color.** 0.62rem Inter (7.5pt in print) against the heading's Cormorant clamp; no status-specific hue, no pill, no border, not interactive—the site's three-grammar rule holds, so glyph plus uppercase text is state and nothing here reads as a control. The mark is `em`-sized by `.state-marker`, so it tracks that type without a per-surface override.

  **Print needs one extra declaration, and it is not this page's.** Three of the four marks *are* backgrounds—filled for `SHIPPED`, cored for `ARCHIVED`, half-filled for `EXPERIMENT`—and Chrome's print dialog leaves "Background graphics" off by default, which would collapse all four to the bare outline `PAUSED` uses. `@media print` therefore sets `print-color-adjust: exact` on `.state-marker::before`. Verified against a control: with the property reverted to `economy`, the same page renders every mark as an identical empty square.

  That rule was scoped to `.resume-canvas .state-marker::before` when #944 introduced it, on the reasoning that the other three surfaces had never needed the concession and a site-wide `exact` would opt every tinted plane into printing. #950 unscoped it: `print-color-adjust` applies to the element it is set on, and that element is the 0.72em mark—so the narrow selector was buying nothing and costing the homepage, `/projects/`, and the detail page their vocabulary on paper. The rule itself moved to `tests/lifecycle-marker.test.js` § print fidelity, alongside the vocabulary it belongs to.

  The résumé's own print cascade may declare `print-color-adjust` for exactly one thing, and it is not the mark: the bullet marker (see *`printBackground: true` in the generator* below). `tests/resume.test.js` asserts that set by enumeration rather than by absence—every print block, every selector in a comma-joined list, exactly one match and it is `.resume-prose ul li::before`. **Absence was the earlier form of that assertion and it could not survive this page needing the property for something else** (#953): "declares none" reads as a policy when what it guards is a residue copy of the lifecycle rule drifting back onto one surface, and the moment a second, legitimate `exact` rule exists the two claims stop being the same sentence. Reading the first block that mentions `resume-canvas` was the other half of the same weakness—a later résumé-specific block sits behind that lookup and is never reached (#956).

  The generator's own `printBackground: true` also paints them into the downloadable file, so the two mechanisms are redundant *there* and neither is provable from it—which is why the stylesheet rule is asserted directly, and `tests/resume.test.js` separately asserts that the marks reach the PDF inked. **That last assertion reads each mark's signature rather than counting one variant, and that is what keeps it free of the content (#957).** It briefly was content-dependent: the oracle counted marks running solid edge to edge, which only `SHIPPED` does, so on a page with no `SHIPPED` entry it counted nothing and compared nothing (#948). The oracle now classifies every mark it finds—solid, cored, half, hollow—and the test compares that sequence against the variants the page declares, in order. Whatever mix of states the résumé holds, each mark owes its own appearance. A renderer that drops the backgrounds turns every filled variant hollow and fails; on a page whose marks are already all hollow it changes nothing about the file, so passing is correct rather than vacuous. Verified with no `SHIPPED` project on the page at all: reverting the `ARCHIVED` fill still fails.

  The value is **looked up from the `projects` collection by slug**, not authored in `src/content/resume/projects/`—a résumé entry's id is its project slug. A project's status therefore has exactly one source, and the résumé cannot drift from the project page. The status → modifier mapping is likewise imported from `src/lib/lifecycle-marker.ts`, and `tests/lifecycle-marker.test.js` fails the build if any surface declares a second one. `tests/resume.test.js` asserts every entry carries a status, that each matches the value its own project page renders, that the set is mixed, that the kicker precedes its heading, and that no lifecycle mark appears anywhere else on the page. It deliberately does not pin *which* states appear: flipping a project's lifecycle is a legitimate content edit, and a hand-maintained list of today's mix would be the one restated figure in a check built to restate nothing.

- **Each entry's destination row comes from the canonical project, in both directions (#947).** `url` and `repo` in `src/content/resume/projects/` mirror the `liveUrl` and `githubUrl` the project of the same slug declares, and the row renders them after the case study, live first. `tests/resume.test.js` derives the expectation from the canonical project rather than from the résumé entry, so a destination the project declares and the résumé omits fails—the direction that used to pass silently, and how Mergepath's `liveUrl` never reached the résumé. A project declaring neither renders its case study alone. Both fields are `z.string().trim()` on **both** collections (#948): the résumé collection alone left surrounding whitespace in the rendered `href`, and Unicode whitespace such as NBSP is not stripped by URL parsing, so a padded address resolved as a relative path on this site instead of opening the product. The rendered `href` is compared exactly against the trimmed frontmatter, which is what keeps that trim load-bearing rather than assumed.

- **Lifecycle marks are confined to the Projects section.** Not experience entries, not the Disney bullets, not Skills, Writing, Education, Certifications, or the availability CTA. The vocabulary means one thing—product/project lifecycle state—and it keeps that precision only by not spreading to metadata that is not lifecycle.

## Semantics & structure

- One `.resume-canvas` container. On desktop it is a 3-column Mondrian grid;
  it collapses to a single column at ≤ 1023px (`--bp-stack`)—margin and
  sidebar hidden; the header (breadcrumbs + name) stays the top tile with the
  metadata panel stacked beneath it—and prints single-column.
- Each visible `<section>` carries a stable `id` (`summary`, `skills`,
  `experience`, `education`, `certifications`, `projects`, `writing`) so the
  sidebar ToC anchors resolve; `scroll-margin-top` offsets the anchor.
- Exactly one `<h1>` (the name); each section has a semantic `<h2>` title;
  each Experience role, Education degree, and Project has a semantic `<h3>`.
- Experience entries with bullets render them as a `<ul>` of `<li>`.
- The sidebar ToC links to every visible section id.
- Title is `Nathan Payne | Résumé`; the page has a resolvable `og:image` and a dedicated one-line meta/OG description. That description is the one field in `src/content/site-copy/resume.md`, which also feeds the ProfilePage JSON-LD and the text on the résumé share card (`og-templates/resume.astro`), so the card and the unfurl cannot disagree (#1166).
- A `Person` + `ProfilePage` JSON-LD graph is emitted. The Person node's `jobTitle` and `address` come from `myself`, and its `alumniOf` list is built by `src/lib/person-json-ld.ts` from `education` and the `experience` entries' `alumniOrganization`, the same list the homepage Person node emits under the same `@id`.

## Dash punctuation

One mark per function, CMOS-aligned, and the page is swept for the spaced dash that is none of them (`tests/resume.test.js` § *renders no spaced en or em dash*—text and accessible names both, since a reader can meet either).

- **Closed em dash** for a single construction split across two parts: role—organization in each Experience `<h3>` (`Senior Product Manager—Disney Entertainment and ESPN Product & Technology`, composed by `ExperienceSection` from `title` and `company`), and project name—descriptor in each Projects `<h3>` (`Five Across—Live Multiplayer Social Bingo Platform`, authored in `src/content/resume/projects/`). Also the meta/OG description and `og:image:alt`. No spaces, ever.
- **En dash** for ranges—`2021–2026` in the Experience meta line, and any other numeric range.
- **Middle dot** for metadata lists: the Experience meta line (`team · location · range`), each project's tech row, the contact line, the destination row, and the Projects section lead. It is also what joins a project's name to its destination in that row's `aria-label`, for the reason § Projects gives for the lead: the name already closes on an em dash, and a second in the same string reads as a typo rather than a break.
- **`→` / `↗`** for navigation—internal or continuation, and external destination respectively. These are the navigation vocabulary, not punctuation, and the sweep does not touch them.
- **Official names keep their canonical styling.** `Certified Scrum Professional - Product Owner (CSP-PO)` is Scrum Alliance's name for the credential, spaced hyphen included; it is pinned as a positive assertion so the exemption stays a decision rather than an oversight.

The Projects and Writing section leads differ from each other on the separator between proposition and URL. That is the same rule applied to two different constructions, not an exception to it—see § Projects.

**The closed dash is held to the word it closes.** An em dash is a break opportunity on *both* sides (UAX #14 class B2), so a narrow column will start a line with the bare mark—`Senior Product Manager` / `—Disney Entertainment and ESPN…`, measured in Chrome at 320px, 360px and 414px. Each `<h3>` is therefore split by `src/lib/em-dash-joint.ts` into head, a `white-space: nowrap` `.em-dash-joint` span holding the last word plus the dash, and tail; only the break *after* the dash survives, which is the one that reads correctly. **A span rather than a word joiner, and that choice is the point:** U+2060 would do the same job and would also put an invisible character into the text layer of a document whose whole purpose is to be machine-read—ATS parsers, PDF extraction, copy-paste. A nowrap run adds nothing, so `tests/em-dash-joint.test.js` can assert head + joint + tail reassembles to the heading exactly, and `tests/resume.test.js` can assert on the rendered page that every dashed heading carries exactly one joint and every dashless one carries none.

## Experience density

Vertical space tracks relevance, and only through layout.

**The `compact` flag is layout only** (#618). An experience entry may set `compact: true` in frontmatter; the `ExperienceSection` then renders it with the `resume-entry--compact` modifier (tighter gaps, a stepped-down title, a 52px rather than 72px logo tile). It touches no copy, and flipping it back restores full weight without editing a word.

The three pre-2016 roles—AJ+ (2013–2016), Current TV (2012–2013), and CNN (2002–2012)—are compact. The two Disney entries (8 and 4 bullets) and BAMTech keep full weight.

**The compact bodies carry the canonical text in full.** #617/#618 also compressed these three bodies by hand to one or two lines each, dropping specific facts (the Adobe CQ CMS publishing pipeline and its syndication, the $60M operating budget, the three named Current TV shows). The canonical résumé has since rewritten all three, and the site now mirrors those rewrites verbatim, so nothing the canonical says about these roles is omitted from the page. Density is a layout decision again, not a prose one.

**What the tests guarantee.** Three things, all checkable in `tests/resume.test.js`:

1. Every role keeps its **full date range**.
2. The **CNN Magic Wall** stays on the page—it is the most memorable line on the résumé.
3. Every compact entry still carries **its** accomplishment, not a dated one-liner. The test pins the whole distinguishing phrase for each—`Renegotiated vendor contracts for $335K in annual savings`, `The War Room with Jennifer Granholm within 30 days of the acquisition`, `Conceived and led development of the CNN Magic Wall`—plus a minimum body length so an entry cannot be reduced to the phrase alone. The phrase and not the striking token in it: pinning `$335K` by itself passes a body saying AJ+ merely *managed* a $335K budget, which keeps the number and drops the fact. "A real accomplishment" is not something a test can recognize; the specific fact each role retains is, which is why the guarantee is written as three named facts rather than a quality bar.

An earlier revision of this section read "compression is emphasis, never erasure." It over-claimed (#735): the sentence promised something about every fact, while what the tests check is the three items above.

## Press row

An Experience entry may close on an **"In the press" row** (`.resume-press`, #1595): independent coverage of the work the entry describes, so a reader can check a launch against a source other than the résumé. It mirrors the link cards attached to the same roles on LinkedIn.

- **Data lives in frontmatter, not the body.** The optional `press` array on an `experience` entry holds `{ outlet, title, url, year? }` per article. The body stays the canonical résumé text, verbatim (§ Content fidelity); the row is a web-only addition beside it. `url` must be `https://`. `year` is optional because not every outlet dates its posts.
- **Markup.** After the entry's `.resume-prose`: a `.resume-press__label` ("In the press:") and a `.resume-press__list` with one `<li>` per article—the headline as an external link (`target="_blank" rel="noopener"`, closing on the `↗` of the navigation vocabulary) followed by a `.resume-press__source` reading `· Outlet, year`. It shares the Writing section's label-and-list rules, so it introduces no new visual grammar.
- **Headlines take house dash style.** A headline is quoted as published except for its dashes: a spaced em dash is closed, because the page-wide sweep (§ Dash punctuation) admits no spaced dash and a headline is not an official name.
- **Screen-only.** `.resume-press` is in the `@media print` hide list, and the PDF is rendered from that cascade, so no press headline, outlet or URL reaches paper or `Nathan-Payne-Resume.pdf`. `tests/resume.test.js` asserts the hide rule, the absence of every press host from the PDF's link annotations, and the absence of every headline from its text.
- **Which entries carry one** is a content decision. Today five entries do: the two Disney roles, AJ+ and CNN carry two articles each, and Current TV carries one; an entry with no `press` renders no shell.

## Downloadable PDF

`/resume/` ships a real, letter-size PDF at **`/Nathan-Payne-Resume.pdf`**—a
recruiter-legible filename, for "attach your resume" forms and ATS pipelines
(#616).

- It is generated **at build time** from the already-built `/resume/` route,
  by `src/integrations/resume-pdf.mjs`, under `page.emulateMedia({ media:
  'print' })`—so the file is exactly the `@media print` cascade below and
  cannot drift from the page. (A committed static PDF is the drift bug class
  of #163 / #164.)
- The generator is invoked from `og-images.mjs`'s `astro:build:done` hook
  rather than registered as its own integration: it needs the same headless
  Chromium and static dist/ server that hook already stands up, and
  `astro.config.mjs` is on the Do Not Touch list (`.ai_context.md`).
- The page margin is the `@page { margin: 0.6in }` rule in the `@media print`
  block (the #420 Safari floor), and only that: the generator passes no
  `margin` to `page.pdf()`, because Chromium does not apply those parameters
  when the page declares an `@page` margin (#1266). The paired tests assert
  the rule in the built stylesheet and the left edge of the text in the built
  PDF.
- **Links are absolutized before the file is written (#683).** The render
  happens over a localhost static server, and Chromium resolves the PDF's link
  annotations against that base—so every root-relative `href` shipped as
  `http://127.0.0.1:<ephemeral port>/...`, dead on any reader's machine and
  varying per build. `absolutizeLinks` in the generator rewrites same-origin
  hrefs to the `site` origin from `astro.config.mjs` (passed in from
  `og-images.mjs`, which captures it at `astro:config:done` because
  `astro:build:done` is not given the resolved config). External URLs and
  `mailto:` already carry an origin and are untouched; in-page `#` anchors are
  skipped so they stay intra-document jumps. `siteUrl` is required—the
  generator throws rather than silently falling back to localhost links.
- Absolutizing interacts with the print sheet's `a[href^='http']::after` URL
  suffix: project **titles** matched that selector for the first time once
  their hrefs became absolute, printing a redundant `/projects/<slug>/` after
  every name, so `.resume-entry__title` joined the suppression list. **Both
  halves of that are now gone (#947), and neither by way of the suffix.** The
  title is no longer a link at all. The destination row is not suppressed but
  hidden outright—`display: none` in the same `@media print` block—so neither
  its links nor any generated suffix reaches paper, and **per-project addresses
  are deliberately omitted from the printed résumé**: the projects-index route
  in the section lead is what survives. See § Projects for that trade and its
  measurement. What the suppression list still holds is the contact line and
  the two section leads—links whose visible text already is their URL, which is
  the rule the list encodes.
- **Nothing in the printed content may be positioned (#923).** Chromium writes
  each printed page's text into the PDF content stream in *paint* order, and a
  `position: relative`/`absolute` element paints in step 8 of the painting
  algorithm (CSS 2.1 Appendix E)—after every non-positioned block and inline
  in the same stacking context. So a positioned element that prints is written
  after all of its page's other text, and the file's reading order stops
  matching the résumé's while every pixel stays identical. That is what an ATS
  parser, assistive tech, `pdftotext -raw`, and copy-paste get.

  The bullet marker is the rule this cost. `.resume-prose ul li::before` was an
  absolutely-positioned square, which forced `position: relative` onto every
  `.resume-prose li`; the four Disney Streaming 2018–2021 bullets were
  therefore written six sections late, after Five Across, and read as
  belonging to Projects. The marker is now a **float** pulled back into the
  gutter by a negative left margin, so the list item stays unpositioned. A
  float was chosen over an inline-block because an inline-block's own advance
  width has to be cancelled by a compensating margin and the two round to
  layout units independently, shifting every bullet's text by a subpixel; a
  float sits outside the line box and moves nothing. Its geometry comes from
  `--bullet-size` / `--bullet-gutter` / `--bullet-offset` on `.resume-prose`,
  which is also where print re-tunes the gutter and the drop.

  `--bullet-offset` must stay smaller than the first line box: `li` is not a
  block formatting context, so a taller float would escape the item and
  shorten the next bullet's lines.

  `.resume-cta`, `.resume-canvas-sidebar-inner`, and
  `.resume-writing__essays li` are also positioned, and are all hidden in
  print—so they are outside this rule, and un-hiding any of them in print
  means giving it the same treatment first.
- **`printBackground: true` in the generator, and it is load-bearing (#925).**
  Chromium's default—and this generator's setting until #925—is Chrome's
  "Background graphics" unchecked, which does not omit a background but paints
  it **white**. The bullet markers are CSS backgrounds on `.resume-prose ul
  li::before`, so every printed bullet carried its indent and an invisible
  square, and the print sheet's `background: #000 !important` for them had
  never once had an effect. The pre-fix file contains all eleven `6 6 re f`
  operators at the same coordinates as the fixed one, each preceded by
  `1 1 1 rg`—which is why a test that merely counts the rectangles passes on
  it, and why `tests/resume.test.js` renders the pages with MuPDF and looks for
  ink in the marker column instead of reading the file's operators.

  The marker stays a background rather than becoming a border: border widths
  floor to whole device pixels while box dimensions round, so a border-drawn
  square comes out 4×4 (four sides at `calc(size / 2)`) or 5×6 (one full-width
  `border-left`) where the background paints 6×6.

  Enabling the flag is contained rather than merely convenient, and that was
  measured, not argued: with it on, the rendered PDF pages differ from the
  previous file **only** in the 9px marker column (pages 1 and 2; page 3 has no
  bullets and is pixel-identical). The print cascade leaves nothing else for it
  to paint—`html`, `body.resume-page`, `.resume-canvas`, the header and the
  content column are forced to `#fff !important`, and every tinted surface is
  hidden outright.

  **The flag fixes the file and only the file, so the print sheet also sets
  `print-color-adjust: exact` on the marker (#953).** `printBackground` is a
  parameter of *this generator*; the other printed output is a reader pressing
  Cmd-P on `/resume/`, where Chrome leaves "Background graphics" off and no
  build artifact exists to notice. Between #925 and #953 the downloadable PDF
  carried all eleven markers and the printed page carried none—text and indent
  intact, the list no longer reading as a list. That is the same sentence #944
  wrote about the lifecycle marks one rule over, and the reason
  `tests/resume.test.js` asserts the *stylesheet* here: the generated file
  cannot distinguish a marker that prints because the CSS asks for it from one
  that prints because `printBackground` painted it anyway.

  The rule is narrow for the same reason #950's is: `print-color-adjust`
  applies to the element it is set on, and that element is the 6px square. The
  rest of this cascade already forces white paper and black text, so `exact`
  there paints bullets and nothing else. Measured the same way #950 was—each
  route rendered to PDF with `printBackground: false`, with and without the
  rule, rasterised at 150dpi and diffed pixel by pixel: the two rasters differ
  in exactly 11 solid squares in the bullet gutter, 7 on page 1 and 4 on page
  2, and are pixel-identical on page 3 and everywhere else. Eleven is the whole
  population—the page has exactly eleven `.resume-prose ul li`, the same count
  as the `6 6 re f` operators above.
- The PDF is an asset, not a route—`@astrojs/sitemap` does not list it.
- The on-page affordance is `.resume-download` inside `.resume-actions`, placed
  after the header contact block and hidden in `@media print`. Clicking it
  fires a `resume_pdf_downloaded` PostHog capture alongside the existing
  `resume_viewed`; the two sibling actions fire `resume_action_clicked` with an
  `action` of `email` or `schedule`, and the end-of-page CTA fires
  `resume_cta_clicked` with a `cta` of `email` or `schedule`.

The Lucide glyphs in `ContactIcon.astro` are transcribed verbatim from the
upstream source (`lucide-icons/lucide@main/icons/<name>.svg`, ISC) so a drift
check is a byte comparison rather than a geometry argument (#704). There is no
icon-library dependency.

## Brand logos (Logo.dev)

- A single `CompanyLogo.astro` (vanilla Astro, no React) renders the logo
  for each **Experience role, the Education entry, and each Certification**
  (keyed off company / school / issuer). Projects and skills get no logo;
  there are no decorative section-title icons.
- Resolution: explicit `logo` override → Logo.dev `website` domain lookup
  (with a `name` lookup then styled initials as the inline `onerror`
  cascade) → if neither `logo` nor `website` is set, styled initials
  directly (no speculative name lookup).
- The Logo.dev publishable token comes from `PUBLIC_LOGODEV_KEY`
  (`import.meta.env`); if unset the component renders initials only. The
  token is never committed.
- Self-hosted asset overrides (via `logo`) are used only where Logo.dev is
  wrong or absent: Current TV (defunct, no live domain) →
  `/images/logos/current-tv.png`, and the CSP-PO cert →
  `/images/logos/csp-po.png` (the official Scrum Alliance certification badge,
  chosen deliberately over the corporate mark Logo.dev would return for
  scrumalliance.org).
- The logo is **decorative** (the company/school/issuer name is the
  semantic text); each `CompanyLogo` includes an initials fallback element.
- Displayed as square "Logo.dev-style" cards: a thin `--rule` border, rounded
  corners, and a light (`--paper`) background. Sized per section—Experience
  company logos ~72px, Education/Certification logos ~56px.
  Square brand marks fill the tile edge-to-edge (corners clipped); a wide
  wordmark (Current TV) is contained and centered with the card showing
  above/below. In each entry the card sits in a head row, vertically centered
  beside the heading + meta line; the Experience description then wraps at full
  width *below* that head row (not indented beside the card). The initials
  fallback reuses the same card.

## Styling

- Laid out in the blog-post Mondrian "composition with margins" format via
  **parallel `.resume-canvas-*` classes** (mirroring `.blog-*`, kept separate
  so the resume isn't coupled to blog-layout changes). The accent margin
  reuses the full red/yellow/blue Mondrian stripe.
- Consumes the site tokens (`--ink`, `--cream`/`--surface`, `--paper`,
  `--rule`, `--accent-gray`, `--red`/`--yellow`/`--blue`) and the Cormorant
  Garamond + Inter pairing—it does not redefine them or import new fonts.
- The content-column section styling stays under the existing `.resume-*`
  classes (sections, entries, skills, certs, writing, `CompanyLogo`).
- In-content links and the header contact links use `--blue-ink`, the site's
  `--blue` accent darkened to pass WCAG AA as body-size text on paper and
  cream (via `--resume-link`), with the `→` arrow convention on the project
  and writing links.
- **Each project entry has a fixed anatomy** (#947), top to bottom: lifecycle kicker, name, tech list, destinations, description.

  The **name is not a link.** It is the entry's identity and is set as typography; every destination lives in the row beneath it, so a single line answers "where can I go from here" rather than that answer being split between a heading that happens to be clickable and a row that is. Each entry's case study is the first link in that row; `.resume-projects__lead` routes to the `/projects/` index as a whole. `tests/resume.test.js` pins the absence, with a control proving the section contains links at all.

  The **destinations row** opens on `Case study`, the entry's own `/projects/<slug>/` page, then shows every URL the entry declares—`Live` for `url`, `GitHub` for `repo`—`·`-separated. The case study leads because it is what the section's introduction promises (the decisions, tradeoffs, and evidence) and what a reader hiring a product manager came for; before it was in the row, reaching it meant going back up to the `/projects/` lead and finding the project again in the index. GitHub stays, because public repositories are what back the "built with AI agents" claim, and a technical reader will want the code. The case study stays on the site, so it takes the internal `→` and opens in the current tab; `Live` and `GitHub` take the `↗` external-link arrow and a new tab, the site's existing convention for leaving it. Every entry must name a published project, because its status kicker, live label and case-study link are all read from it: `ProjectsSection` fails the build for an entry whose project is drafted, renamed or missing, the same call the homepage Builds grid makes, rather than render a row with no status, the default `Live` label, and a link to a page the build never emits. Labels rather than URLs, so seven rows stay one line each. The rendered set is asserted against the canonical project rather than a list in the test, and since the visible label names no address, each link carries an `aria-label` naming its project—seven rows otherwise all read "Case study · Live · GitHub".
- Skills render as inline `·`-joined lists.
- Any transition uses the `--motion-*`/`--ease-*` tokens (no bare `ms`/`ease`).

## Print (three-page PDF, ATS-safe)

- US Letter, 0.6in margins; the 8.5in width constraint lives **inside
  `@media print` only**.
- The canvas collapses to a single content block in print: the accent
  margin, the metadata panel, the sidebar (ToC + highlights), the
  breadcrumbs, the header action row (`.resume-actions`), the closing
  availability CTA (`.resume-cta`), and the footer are **hidden**; the header
  (with the contact line) and the content column print. Because
  `src/integrations/resume-pdf.mjs` renders under `emulateMedia({ media:
  'print' })`, every one of those hides applies to the downloadable PDF too—an action button is meaningless on paper, and the printed contact line
  already carries the address.
- The **Writing** section collapses to just its lead line in print (the blog
  CTA linking nathanpayne.com/blog); the blurb, the "Selected essays" label,
  and the essay list are hidden, since their links can't be followed on
  paper. The on-screen Writing section is unchanged.
- The **Projects** intro collapses the same way: the Built with Agents lead
  (nathanpayne.com/projects) prints; the one-line blurb is hidden.
- Section divider rules (the `border-top` between sections) are dropped in
  print and the reserved padding reclaimed; the bold section titles carry the
  separation. This buys vertical space toward the three-page fit.
- Forces black-on-white regardless of screen colors (text, bullet `::before`
  squares, and link underlines/borders all forced to `#000`). The bullet-square
  half of that only began to have an effect in #925, when the generator started
  passing `printBackground: true`—see *Downloadable PDF* above. Resume links
  print with a real underline (`text-decoration` + `text-underline-offset`)
  rather than a `border-bottom`, so the rule clears descenders.
- `page-break-inside: avoid` on each work entry, project, certification, and
  prose list item (so a bullet is never sliced mid-line); `break-after: avoid`
  on section titles; `orphans`/`widows` on prose and bullets. The two tall Experience
  entries (Disney NCP, CNN) get `break-inside: auto` so they fill page
  tails instead of bumping wholly and stranding space. (In print the bullet
  list and the certifications list render as block flow, not the screen's CSS
  grid: grid containers don't fragment reliably across pages and Safari slices
  grid items at the page edge. Block flow lets `break-inside: avoid` +
  `orphans`/`widows` keep each bullet and certification whole.)
- Brand logos are **hidden in print** (`@media print { .company-logo {
  display: none } }`); the company/school/issuer name remains as text.
- Descriptive-text external links get their URL appended for hard copy
  (`a[href^="http"]::after`); links whose visible text is already the URL
  suppress this.
- Targets **three balanced pages** at a readable body size (9.5pt body,
  1.35 leading, 0.6in margins). The earlier two-page target over-compressed
  ~3 pages of content into ~2.2 and stranded the remainder on a near-empty
  page 3; decompressing to readable type fills three pages with the same
  content. The body landed at 9.5pt/0.6in rather than the first-pass 10pt/0.7in
  (issue #420 Contingency B) because **Safari, exporting via a physical-printer
  target, lays out ~11% less content per page than Chromium**—at 10pt/0.7in
  the Writing tail spilled onto a 4th page (and, when saved as 3, was silently
  dropped) in Safari. Safari is the calibration renderer; the Tier-2 print gaps
  and the body size/leading are the fine-tune dials—nudge tighter if the tail
  spills, looser if page 3 lands thin. See issue #420.
- The #617 / #618 trims took the print content from ~2.65 to ~2.56 US-Letter
  pages (measured in Chromium print emulation at 7.3in × 9.8in), so the
  document still lands on three pages, with page 3 a little lighter. The
  three-page target itself is unchanged: #420 established that forcing two
  pages over-compresses this much content.
- Restoring the canonical pre-2016 bodies and the two-paragraph summary added about eight printed lines and spilled the last project and the Writing lead onto a fourth page. The print-only vertical gaps took a second ~20% cut (horizontal gaps, the bullet gutter, and the type scale are unchanged), which returns the Chromium-generated PDF to three full pages (52/51/50 extracted lines). Page 3 now has no slack: the next addition to the résumé will spill again, and Safari, which fits ~11% less per page, may already print four from the browser. The project-entry band (#1397, § Content fidelity) bought back four lines: page 3 extracts at 46 lines on a local Chromium build, against 50 before, with every project entry at three printed lines or fewer. The type size is the next dial, and it is a readability trade rather than a spacing one. The canonical's PlayStation 5 relaunch bullet (#1594) then added two printed lines and put the Writing lead alone on a fourth page. A third, smaller nudge to the three most-repeated print gaps (section 0.44 → 0.36rem, entry 0.42 → 0.34rem, bullet 0.11 → 0.08rem) returns the file to three pages at 50/51/47 extracted lines, with roughly 34pt free at the foot of page 3. That nudge first cost a page break inside Certifications, with the third entry opening page 3. The owner then cut that entry, a 2012 Turner leadership course, from the canonical résumé; with two certifications the section closes page 2 and **Projects opens page 3** (50/51/45 extracted lines). `tests/resume.test.js` asserts that page 3 begins with the Projects heading. Page 2 is now full to within 2pt of its bottom margin, so the next line added above Projects will move that break. The December 2026 canonical edits (the Domains skills row removed, the On-Device Activation bullet rewritten) took one line off page 1 and left the breaks where they were: 49/51/45 extracted lines, with Projects still opening page 3. The December 27, 2026 canonical edits (#1639: the AJ+ support-team sentence added, AI PR cycle time removed from the Disney platform health bullet, "median" corrected to "average") changed no page's count. AJ+ gains one printed line and the platform health bullet gives one back, both on page 2, so the file measures 49/51/45 extracted lines before and after, on macOS and Linux Chromium alike, with Projects still opening page 3.

## Content fidelity

The content is authored **verbatim** from the canonical resume—
`job-search/nathan-payne-resume.md` in the private `nathanjohnpayne/docs`
repository, which is the single source document, not a directory of
variants—not paraphrased. The contract binds the **collection-backed bodies**—the `myself`, `experience`,
`education`, `certifications`, and `resumeProjects` entries—and it is about
*fidelity*, not *completeness*: a sentence in those bodies appears as the
canonical writes it, and they may carry less than the canonical does, but never
something it does not say and never a rewording of what it does.

**The sidebar highlight cards are deliberately outside it.** They are marquee metrics condensed to fit a card, and they live in each `experience` entry's `highlights` frontmatter, beside the body they summarize but not in it (#1166): the NCP card (`disney-ncp`, `highlights.ncpv3`) compresses the bullet's device list to "five device families" and its "two codebases and two teams" to "two teams." That is a paraphrase by design, and scoping the contract this way is what keeps it from classifying the shipped implementation as drift. Keeping a card next to its role is what makes an edit to the role's bullets visit the card too; it does not make the card a mirror of them. A card may condense a claim, never strengthen it: the NCPv3 card states the Rust app's retirement and the team merge as what the investment was *for*, as the bullet does, because NCPv3 had not reached MVP when Nathan left Disney. "Retiring the parallel Rust app" and "merging two teams," which read as completed outcomes, are pinned as negative assertions on both surfaces.

Drift is a *divergent* sentence—the failure mode #850 recorded, where the canonical said one thing and the mirror said another—and nothing in this repository compares the two surfaces automatically, so it is worth knowing which failure you are looking at. The canonical is private, so no check here can read it. What is checked is whether each project entry has been reviewed against its case study since either last changed, which is a different question; see *Claims review* below.

In particular:

- The CSP-PO certification is attributed to **Scrum Alliance** (the
  credentialing body), not the training provider.
- The summary opens with the 20+-years platform framing and names Disney+, Hulu, and ESPN. #617 cut it to one paragraph of ~55–75 words; the canonical has since grown it to two paragraphs (~90 words), the first carrying the Disney scale and the platform method, the second opening on the AI-augmented development focus. The test holds it under 100 words in exactly two paragraphs.
- Six experience entries span Disney NCP (2021–2026) back to CNN
  (2002–2012).
- Each project entry is one paragraph of 190–280 characters of rendered text, so the seven read as peers at about three printed lines each (#1397). The band is a proxy: a character count cannot guarantee a line count in a proportional font, so the measured line counts are recorded under § Print rather than asserted. Before the band they ran from 199 to 516 characters, and Matchline and Five Across each took five printed lines. The canonical was normalized first (Fable's editorial pass, every claim checked against its case study, every audited qualifier kept), and every `job-search/` résumé Markdown file now carries the same seven bodies; the tailored `.docx` and `.pdf` files are the archive of what was sent. `tests/resume.test.js` holds the band on the rendered page: it measures each entry's built `.resume-prose` text, so markup never counts, and requires exactly one paragraph. Since the mirror copies the canonical verbatim, a failure means trimming the canonical entry first and copying it back.

## Claims review

The `resumeProjects` bodies summarize the case studies in `src/content/projects/`, and before #1165 nothing linked the two: a case study gained a qualification and the résumé kept the older, stronger claim (#1164). This section is the link. It sits beside § Content fidelity because it does not replace it; the two contracts answer different questions.

**Source-of-truth roles.** Each document owns one thing:

- **The project page owns the claims.** Facts, qualifiers, counts, dates and status come from `src/content/projects/<slug>.mdx`. Status and destination links already follow this rule, since `ProjectsSection` reads them from the `projects` collection (§ Projects).
- **The canonical résumé owns the wording.** The compact résumé rendition of each project is written in the canonical, and the site copies it verbatim, per § Content fidelity.
- **Changes flow one way: project page → canonical → site mirror.** A project-page change triggers a review of the canonical entry. Nothing in this repository writes to the canonical, and the canonical is never generated from project frontmatter. Syncing a project-owned résumé field into the canonical by script was considered and deferred; revisit it only if the Projects section stops being tailored per role, or if drift recurs with this check in place.

**The stamp.** Each `src/content/resume/projects/<slug>.md` entry records the pair it was last reviewed as, in frontmatter:

```yaml
claimsReviewed:
  caseStudy: "<sha256 of the case study>"
  resume: "<sha256 of this entry's body>"
  date: "<YYYY-MM-DD of the review>"
```

The entry's id is its project slug, and the case study is the file under `src/content/projects/` that declares that `slug`. `caseStudy` is the SHA-256 of that file's bytes as stored, frontmatter included, since status, qualifiers and dates live there too, with one exception: its top-level `aiUse` frontmatter block is removed first (#1514). The AI-use disclosure says how the page was written and makes no project claim, so adding it, or later editing its statement or its `reviewed` stamp, leaves `caseStudy` current. The removal is exact: inside the frontmatter only, the `aiUse:` key line (unquoted, at column 0) and the lines nested under it (the indented lines that follow, and any blank lines between them), wherever the key sits; the body is never touched, even where it contains `aiUse:`. Every other byte counts, and a file without `aiUse` hashes as its raw bytes, so no stamp written before #1514 moved. The scan is checked against a YAML parse, and a block it cannot remove exactly, such as a quoted `"aiUse":` key, fails the check rather than hashing around it. The one definition is `caseStudyClaimsHash` in `src/lib/claims-review-stamp.mjs`, which the test imports. `resume` is the SHA-256 of the entry's Markdown body as UTF-8: everything after the line that closes the frontmatter (`---` on a line of its own), with leading and trailing whitespace removed. The body alone is hashed so that writing a new stamp, or editing `order`, `tech`, `url` or `repo`, cannot invalidate it; outer whitespace is dropped so an editor adding or removing the final newline is not a change to review. Both digests are lowercase hex. The schema in `src/content.config.ts` requires the stamp on every entry, rejects unknown keys, and requires `date` to be a real calendar date. Quote all three values: an unquoted `date` parses as a YAML timestamp and fails the schema.

`tests/resume-claims-review.test.js` discovers every entry from the collection directory, never from a list of slugs, so an eighth project is covered when it lands. It fails when an entry has no matching case study, or when either hash no longer matches its stamp: a case-study edit that may have changed the evidence, or a résumé-entry edit that may have changed the claim. It does not require the reverse link. The résumé selects projects, so a case study with no résumé entry is curation rather than drift.

**What a passing stamp proves, and what it does not.** A pass means the review is **current**: nobody has changed either side since a person last compared them. It does not prove the claims agree. That judgment stays with the reviewer, and the check exists to make sure the review happens. The cost is deliberate. Every edit on either side trips it, typo fixes included, and each one costs a single deliberate stamp update.

**What it cannot cover.** The canonical is private and is not available in CI, so the check cannot read it. It cannot tell whether the site entry still matches the canonical word for word; that remains the manual contract in § Content fidelity. Nor can it detect a canonical edit that was never copied into the site. It sees only the two files in this repository.

**The remedy.** When the check fails, the failure message names the side that changed and carries this procedure, so whoever hits it does not need the issue. The order is the same whichever side changed: an edit made directly to the site entry breaks verbatim fidelity, so the remedy starts at the canonical either way.

When the case study changed (or the entry has no stamp), the message first asks for the case study's summary fields to be re-read against its body, and for `/projects/` and `/` to be checked after the deploy. That step is not about the résumé: this check is simply where every case-study edit already fails, so it is the one place sure to reach whoever made the edit—as long as the project has a résumé entry, which every published project has today. It comes before the stamp because the `caseStudy` hash covers the whole file except its `aiUse` block. The procedure itself is `docs/agents/operating-rules.md` § Changing a Project's Case Study (#1395).

1. Re-read the canonical's entry for the project (`job-search/nathan-payne-resume.md` in `nathanjohnpayne/docs`, checked out at `~/GitHub/docs`) against the case study.
2. If a claim no longer holds, revise the canonical first. Edit it on disk and let the auto-commit "vault backup" job commit it; a targeted commit would sweep in the owner's unrelated edits in progress. If every claim still holds, the canonical needs no edit.
3. Copy the canonical entry verbatim into `src/content/resume/projects/<slug>.md`.
4. Update `claimsReviewed` with the new hashes and the date. The failure message prints the replacement stamp, computed from the files as they stand; if step 3 changed the body, rerun the test for the new `resume` hash.

All seven entries were first stamped on 2026-10-07. The stamps record the state after #1164, which corrected the three entries the #1163 audit found claiming more than their case studies support (Five Across, Matchline and Mergepath); the audit compared the other four (Device Source of Truth, Friends & Family Billing, Override and Swipe Watch) against their case studies and found them consistent (#1163, finding 4), and no case study changed between that audit's baseline and the first stamp.

## Acceptance criteria

1. `/resume/` builds to `dist/resume/index.html` with no Zod schema errors.
2. The seven visible section `<h2>` titles render in order; no References;
   Awards is absent while its empty scaffold is dormant.
3. Each Experience role / Education / Certification renders a `.company-logo`
   (logo or initials fallback).
4. Experience renders `<h3>` roles and `<ul>`/`<li>` bullets.
5. Certifications (2) and Projects (7) are present; CSP-PO credits Scrum
   Alliance.
6. The emitted CSS hides `.company-logo` inside an `@media print` block.
7. The page exposes a resolvable `og:image` and a `Nathan Payne | Résumé`
   title.
8. The header renders a screen-only `.resume-download` link to
   `/Nathan-Payne-Resume.pdf`, that path resolves to a real letter-size PDF in
   `dist/`, and the file is absent from the sitemap.
8b. `.resume-actions` holds exactly three `.resume-action` affordances—Download PDF, Get in touch (`mailto:`), Book time (`/book/`, same tab)—each carrying a Lucide glyph, and the `download` glyph matches upstream Lucide path data byte for byte.
8c. `.resume-cta` closes the content column with exactly two links (Get in touch, Book time) and **no** self-link back to `/resume/`.
8d. The emitted CSS hides both `.resume-actions` and `.resume-cta` inside `@media print`, and neither "Book time" nor "Get in touch" appears in the text of the generated `Nathan-Payne-Resume.pdf`.
8a. No link annotation in the generated PDF points at `127.0.0.1` or
    `localhost`, and every one carries an `http(s):` or `mailto:` scheme.
8f. Every bullet on the page renders a **visible** marker in the PDF. Counting
    rectangles is not this criterion: `printBackground: false` emitted every
    one of them in white (#925), so the check renders the page with MuPDF and
    looks for ink.
8e. The PDF's **content stream**—not its rendered pages—carries the résumé in
    the page's own order: every Experience role is followed by its own summary
    and bullets before the next role begins, every printed block follows
    `/resume/`, each bullet appears exactly once, and the document is three
    pages. Read with `pdftotext -raw`, because ordinary extraction and page
    images both reconstruct order from coordinates and so pass on a file whose
    reading order is wrong. Every one of these assertions also runs against
    `tests/fixtures/known-bad-resume-pre-923.pdf` and is required to FAIL on
    it.
9. The visible header title is a single role title equal to the JSON-LD
   `jobTitle`; the summary is two paragraphs of 55–100 words, the first naming Disney+/Hulu/ESPN and the second opening on the AI-augmented focus.
10. AJ+, Current TV, and CNN render with `resume-entry--compact`, keep their
    full date ranges and their canonical bodies, and the CNN Magic Wall is still present.
11. Every `resumeProjects` entry links by its id to exactly one case study and carries a `claimsReviewed` stamp whose `caseStudy` and `resume` hashes match the current files; a stale stamp fails with the side that changed, the four-step remedy, and the replacement stamp (§ Claims review).
