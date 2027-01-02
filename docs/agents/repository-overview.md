# Repository Overview

### Project Summary
Static personal portfolio, project, and blog site for [nathanpayne.com](https://nathanpayne.com). Built with **Astro** (static site generator)—outputs pre-rendered HTML/CSS/JS with no server runtime. Deployed to Firebase Hosting.

### Architecture
Astro pages, layouts, and content collections generate the full static site into `dist/`:

| File | Role |
|------|------|
| `src/pages/index.astro` | Homepage markup—Mondrian grid layout, panel interactions. |
| `src/pages/blog/index.astro` | Blog listing page. |
| `src/pages/blog/[...slug].astro` | Dynamic blog post pages, including nested content paths, rendered from Content Collections. |
| `src/pages/projects/[slug].astro` | Dynamic project detail route (Content Collections) with per-project meta, canonicals, and JSON-LD. |
| `src/pages/projects/index.astro` | Project index grid page—auto-populated from the projects collection. |
| `src/pages/resume.astro` | Resume page rendered from resume-specific content collections and section components. |
| `src/pages/book.astro` | `/book/`: the site's own version of the Cal.com profile page. One card per public Cal.com event type from the `booking` collection (`src/content/booking/*.md`, mirrored from the account by hand), each linking to its booking page on Cal.com; links only, nothing from cal.com loads. URLs and the headline come from `src/lib/booking.ts`; copy from `src/content/site-copy/book.md`; share card `src/pages/og-templates/book.astro`. Spec: `specs/book-page.md`; checks: `tests/book.test.js`. |
| `src/pages/brand.astro` | `/brand/`: the download page for the logo system in `public/images/brand/`. One card per family from `BRAND_FAMILIES` in `src/lib/brand-assets.ts` (preview, when to use it, a download link per file), then the palette, type and rules; the files are linked in place, not moved. Copy from `src/content/site-copy/brand.md`; share card `src/pages/og-templates/brand.astro`. Spec: `specs/brand-page.md`; checks: `tests/brand.test.js`, which fails unless every file in the brand directory is listed exactly once. |
| `src/pages/how-i-write.astro` | `/how-i-write/` (#1494): the policy page on how the posts and case studies are written. Its copy is the Markdown body of `src/content/site-copy/how-i-write.md` (description and share line in the frontmatter); path and title in `src/lib/how-i-write.ts`; share card `src/pages/og-templates/how-i-write.astro`. Every page links to it just before Privacy through `src/components/HowIWriteLink.astro` (the footer's `pencil-sparkles` icon lives in `NavIcon.astro`). Spec: specs/how-i-write.md. |
| `src/pages/rss.xml.ts` | RSS feed endpoint (via `@astrojs/rss`). |
| `src/pages/404.astro` | Custom error page. |
| `src/pages/test-fixtures/privacy/[...index].astro` | Test-only `/test-fixtures/privacy/` page for the #1079 privacy acceptance suite. `getStaticPaths` returns the route only in the `privacy-test` Astro mode (`npm run build:privacy-test`), so a production build never contains it. See specs/analytics-privacy.md § Test Fixture. |
| `src/lib/privacy-flag.ts` | Build-time flag for the #1079 privacy controls, committed on since #1233. Components call the parameterless `privacyControlsEnabled()` / `isPrivacyTestBuild()`; see specs/analytics-privacy.md § Feature Flag. |
| `src/pages/privacy/[...index].astro` | `/privacy/` (#1079): what the site collects, who receives it, retention, the analytics controls (`src/components/privacy/ui/PrivacyControls.astro`), Global Privacy Control, and the limits of opting out. `getStaticPaths` returns the route only when `privacyControlsEnabled()`, so a build with the flag off would have no `/privacy/`. Its description and share-card line are `src/content/site-copy/privacy.md`, read through `getSiteCopy('privacy')`. Every factual sentence traces to `docs/privacy/inventory.md`; the notice (`src/components/privacy/ui/PrivacyNotice.astro`, mounted by `PrivacyBody`) and the footer link (`src/components/privacy/ui/PrivacyLink.astro`, placed by `Footer.astro`, the homepage Connect panel, and the 404) are the other two surfaces. Checks: `tests/privacy-ui.test.js` and `tests/privacy-ui/`. See specs/analytics-privacy.md § UI Hooks. |
| `src/lib/blog-order.ts` | Shared blog category vocabulary, editorial comparator (featured, then category, then date), and the `homepageRank` selector for the homepage Writing list. |
| `src/lib/lifecycle-marker.ts` | Shared project-status → `.state-marker` modifier vocabulary. Every surface that shows lifecycle (homepage Builds row, `/projects/` card kicker, detail-page STATUS cell, and the résumé's Projects kicker) imports it; a second copy of the mapping fails `tests/lifecycle-marker.test.js`, which also pins that list of consumers so this row cannot silently fall behind it. |
| `src/layouts/BaseLayout.astro` | Base wrapper—SEO meta, Open Graph tags, JSON-LD, GA4 snippet, font preconnects. |
| `src/layouts/BlogPost.astro` | Blog post layout (three-column Mondrian-inspired grid with sidebar). |
| `src/layouts/ProjectLayout.astro` | Project page layout. |
| `src/layouts/OgCard.astro` | OG image card template (1200×630). |
| `src/styles/global.css` | Shared styles—Mondrian homepage grid, project/blog pages, motion system, responsive, accessibility. |
| `src/content/blog/**/*.md` | Recursively discovered Markdown blog posts with required editorial category, optional featured flag, optional `homepageRank` for the homepage Writing list, and optional SEO-only title/description fields. |
| `src/content/projects/**/*.{md,mdx}` | Recursively discovered project source files—each **non-draft** file generates a project page and index entry (`getStaticPaths` filters `draft: true`). `.mdx` only where the body places a case-study component mid-prose; plain `.md` is the default and stays valid, and `projects` is the only collection whose glob accepts `.mdx`. Optional `seoDescription` keeps search snippets concise without shortening on-page case-study copy. See `specs/project-pages.md` for authoring guide. |
| `src/components/ProjectHero.astro` | Project hero header; `variant` prop covers wide/narrow screenshot layouts (#470). |
| `src/components/MetadataStrip.astro` | Strip-only project metadata table (topics/format/focus/status); the STATUS cell alone carries the lifecycle mark, and the screenshot surface is owned by `ProjectLayout`. |
| `src/components/resume/*` | Resume section components and Logo.dev-backed company/school/issuer logo rendering. |
| `src/components/posthog.astro` | PostHog analytics bootstrap; no-ops when `PUBLIC_POSTHOG_PROJECT_TOKEN` is unset. |
| `src/content.config.ts` | Content Collections schema definition (Zod-validated frontmatter). |
| `src/content/site-copy/*.md` | Page and publication copy that several surfaces repeat (#1166): `blog.md` (publication name, `/blog/` description, RSS channel description, homepage and résumé Writing introductions), `projects.md` (`/projects/` metadata with a derived `{count}`, social line, homepage and résumé introductions), `home.md` (homepage description, Person description, share-card line), `resume.md` (résumé metadata and share-card description), `privacy.md` (the `/privacy/` page's description and share-card line, built only while the #1079 flag is on), `book.md` (the `/book/` page's description and share line, which is also its deck), `brand.md` (the same two fields for `/brand/`), and `how-i-write.md` (the same two fields for `/how-i-write/`, plus the page's copy as its Markdown body, the one entry with a body). Loaded through the `siteCopy` collection, one strict schema per entry in `src/lib/site-copy-schema.ts`, and read with `getSiteCopy()` from `src/lib/site-copy.ts`. None of them is a blog post. |
| `src/plugins/remark-mermaid.mjs` | Mermaid metadata contract—requires accessible title/description fields, accepts an optional visible `caption`, and rejects fences on unsupported Markdown surfaces. |
| `src/plugins/rehype-mermaid-accessibility.mjs` | Accessibility wrapper and clean render-error fallback around `rehype-mermaid`; builds the `<figure>` / `role="img"` graphic / `<figcaption>` contract both diagram surfaces share. |
| `src/plugins/rehype-figure-captions.mjs` | Rehype plugin—wraps images in `<figure>` with a `<figcaption>` from alt text. Does not number them. |
| `src/plugins/rehype-figure-numbers.mjs` | Rehype plugin—numbers images and Mermaid diagrams in one document-order sequence (#998). Runs last of the figure plugins. |
| `src/plugins/rehype-color-chips.mjs` | Rehype plugin—renders constrained inline color chips from markdown markup. |
| `src/integrations/og-images.mjs` | Astro integration—build-time OG image generation via Playwright screenshots. |
| `src/integrations/robots-sitemap.mjs` | Astro integration—rewrites the `Sitemap:` line in `dist/robots.txt` at build time to match the actual filename generated by `@astrojs/sitemap`. Prevents #163-style drift between the declared sitemap URL and the real build output. |
| `astro.config.mjs` | Astro configuration—site URL, integrations, markdown plugins, Shiki syntax highlighting. |
| `firebase.json` | Firebase Hosting config—cache headers, security headers, deploy target. |

All source lives in `src/`. The build outputs to `dist/` (gitignored), which is what Firebase deploys.

### File Inventory
```
astro.config.mjs            Astro configuration
tsconfig.json               TypeScript configuration (extends astro/tsconfigs/strict)
package.json                Dependencies and scripts (dev, prebuild, build, preview, lint, test, test:e2e; no deploy alias, see DEPLOYMENT.md)
.env.example                Public client env var examples for local development
firebase.json               Firebase Hosting config
.firebaserc                 Firebase project alias
src/
  pages/                    Astro page routes (auto-generates HTML)
  lib/                      Shared position and editorial ordering helpers
  layouts/                  Layout components (BaseLayout, BlogPost, ProjectLayout, OgCard)
  content/blog/             Markdown blog post source files
  content/projects/         Markdown project source files (content collection)
  content/{bio,myself,experience,education,skills,certifications,resume}/
                            Active homepage and resume content collections
  content/awards/           Dormant resume scaffold; register the collection and restore page wiring when the first real entry lands
  components/               Astro components (ProjectHero, MetadataStrip)
  content.config.ts         Content Collections schema (Zod)
  styles/global.css         Global stylesheet (design tokens, grid, motion, responsive)
  plugins/                  Custom Remark/Rehype processors
  integrations/             Custom Astro integrations (OG image generation, robots.txt sitemap auto-sync)
public/
  favicon.svg               The NP mark, a copy of images/brand/np-mark.svg—served for direct fetches, not linked
  favicon.ico               16 (monogram-free tile), 32, 48—a copy of images/brand/np-favicon.ico
  favicon-32x32.png         Rasterized favicon (32px)—a copy of images/brand/np-mark-32.png
  apple-touch-icon.png      Apple touch icon (180px)—a copy of images/brand/np-mark-180.png
  site.webmanifest          Minimal web app manifest; its 192/512 icons point at images/brand/
  robots.txt                Crawl directives
  fonts/og/                 Self-hosted fonts for OG image rendering
  fonts/site/               Self-hosted Cormorant Garamond and Inter (static woff2), with the OFL texts one level up
  images/brand/             NathanPayne.com logo system exports (see docs/brand-logo-usage.md)
dist/                       Build output (gitignored)—deployed to Firebase
tests/                      Vitest + Playwright tests for metadata, layout, interactions, routes
specs/                      Feature specifications and acceptance criteria
rules/                      Repository-level binding constraints
plans/                      Feature rollout and migration plans
scripts/ci/                 CI enforcement scripts
scripts/brand/              Logo system generator (one-off authoring tool; deps installed ad hoc)
scripts/fonts/              Regenerates public/fonts/site/ from pinned upstream fonts (run by hand; needs fonttools and brotli)
styles/                     Repository-owned Vale rules for prose linting
.github/workflows/build-and-test.yml
                             Runs on every PR + push to main: npm ci, npm test
                             (astro build && vitest run), npm run lint (#632, #563)
.github/workflows/build-artifact.yml
                             Push to main: credential-free production build,
                             attested dist/ archive; the only source scripts/deploy-artifact.sh deploys (#1238)
.github/workflows/booking-drift.yml
                             Weekly + manual: scripts/booking-drift.mjs compares the booking collection with
                             Cal.com's public event types and opens or comments on one issue (#1575)
docs/                       Extended documentation (agent processes)
screenshots/og/             Checked-in OG card references (see below)
.github/screenshots/        PR, issue, and generated audit screenshot evidence
AGENTS.md                   Agent instructions index
REVIEW_POLICY.md            Multi-identity review workflow
README.md                   Human-facing project documentation
DEPLOYMENT.md               Deploy instructions
CONTRIBUTING.md             Contribution guidelines
.ai_context.md              Supplemental AI agent context
```

### `screenshots/og/`—OG card references

A convenience for humans and agents reading the repo: look at a social card without running a build. **Not a build input.** `dist/og/**` is generated at build time and is what actually ships, so a stale reference misleads a reviewer rather than serving a wrong card to a visitor.

Refresh it after changing an OG template, adding a page, or editing copy that a card renders:

```bash
npm run build && npm run og:refresh
```

`npm run og:refresh` mirrors every card in `dist/og/**` into `screenshots/og/`, flattening `dist/og/<section>/<slug>.png` to `<section>-<slug>.png`, and deletes references whose template no longer exists. `--dry-run` reports without writing.

**Do not diff these as bytes.** PNG encoding varies between environments, so a committed reference routinely differs byte-wise from a fresh build even when the rendered card is identical—`cmp` reports drift everywhere and is useless as a staleness check. Whether a card *should* have changed is a human read (#876).

To find which cards actually changed, diff pixels instead. On the #1089 refresh, rasterization noise was 70–270 pixels per card, confined to text edges, while every real change (a new tag, a reworded description, a reading time that had moved) ran to thousands. Count pixels whose channel difference exceeds 16 and read anything far above the noise band; that is how the refresh found four references already stale before it.

---

The repository enables current-head external-review enforcement through `codex.external_review_gate.enabled`; see [the local review policy](../../REVIEW_POLICY.md#external-clearance-enforcement-in-this-repository) for activation and approval-count rollout requirements.

When an ordinary Codex-enabled external-clearance check blocks, it reports informational author/freshness request evidence, its linked acknowledgement, age and configured budgets, and existing provider observations ([mergepath#1276](https://github.com/nathanjohnpayne/mergepath/issues/1276)). These diagnostics bind request age and acknowledgement to an exact `@codex review` command comment; later prose mentions do not replace that evidence. The filter preserves requester deduplication, clearance, blocked exits, and the agent's responsibility to request review.

### Published article aliases

Keep `/blog/the-product-did-not-travel/` as the article's canonical route when editing its title; the slug never changed when the title did, so no old-title redirect exists or is needed. Preserve section anchors used by shared links: a renamed heading keeps its original id on a `<span id>` directly above it. `tests/blog-shared-links.test.js` checks the title metadata and the original fragments.
