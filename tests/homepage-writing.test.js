import { afterAll, beforeAll, describe, it, expect, beforeEach } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import {
  blogSlugFromPath,
  findBlogMarkdownFiles,
  findFilesRecursively,
} from '../scripts/lib/blog-file-inventory.mjs';
import { parseFrontmatter } from '../scripts/lib/parse-frontmatter.mjs';
import { serveStatic } from '../src/integrations/og-images.mjs';
import { EXPECTED_HOMEPAGE_WRITING } from './helpers/blog-editorial-order.js';
import { FIFTH_WRITING_LINK_VIEWPORTS } from './helpers/homepage-writing-viewports.js';
import { writeSanitizedDOM } from './helpers/dom.js';

// Guards the homepage Writing block against the drift reported in #523. The
// block is generated from the blog collection: the published posts carrying a
// `homepageRank`, in rank order, at most HOMEPAGE_WRITING_LIMIT of them (#619,
// hand-curated since 2026-09-30) — so:
//   1. it must NOT assert a hardcoded post count that can fall behind the blog
//      collection (the old copy said "Three pieces" while five were published);
//      the expected count is derived from the collection and the cap instead;
//   2. each generated link must resolve to a real built post, so a renamed or
//      unpublished post can't leave a dead homepage link.
// Reads the built dist/ HTML (`npm test` runs `astro build` first).

const DIST = resolve(__dirname, '../dist');
const CONTENT_DIR = resolve(__dirname, '../src/content/blog');

// Mirrors HOMEPAGE_WRITING_LIMIT in src/lib/blog-order.ts, which the schema
// also enforces as the maximum `homepageRank`.
const WRITING_LIST_LIMIT = 5;

const allPosts = findBlogMarkdownFiles(CONTENT_DIR).map((filePath) => ({
  slug: blogSlugFromPath(filePath, CONTENT_DIR),
  data: parseFrontmatter(readFileSync(filePath, 'utf-8')) ?? {},
}));

const publishedPosts = allPosts.filter((post) => post.data.draft !== 'true');

const curatedPosts = EXPECTED_HOMEPAGE_WRITING.map((slug) =>
  publishedPosts.find((post) => post.slug === slug),
);

// parseFrontmatter returns scalars as strings, so ranks are compared as numbers.
const rankedPosts = publishedPosts
  .filter((post) => post.data.homepageRank !== undefined)
  .sort((a, b) => Number(a.data.homepageRank) - Number(b.data.homepageRank));

/** Post links only — the trailing "View all writing" link is not a post. */
function postLinks() {
  return [...document.querySelectorAll('.writing-list a')].filter(
    (a) =>
      (a.getAttribute('href') || '').startsWith('/blog/') && a.getAttribute('href') !== '/blog/',
  );
}

function readDistHtml(relativePath) {
  return readFileSync(resolve(DIST, relativePath), 'utf-8');
}

function setupDOM(rawHtml) {
  // Scripts are removed on a detached document and the doctype preserved by
  // the shared helper — see tests/helpers/dom.js for why both matter.
  writeSanitizedDOM(rawHtml);
}

describe('homepage Writing block (#523)', () => {
  beforeEach(() => {
    setupDOM(readFileSync(resolve(DIST, 'index.html'), 'utf-8'));
  });

  it('does not hardcode a post count that can drift from the blog collection', () => {
    const list = document.querySelector('.writing-list');
    expect(list, '.writing-list missing').not.toBeNull();
    const prose = list.previousElementSibling?.textContent ?? '';
    // A literal "<N> pieces/posts" claim (e.g. the old "Three pieces") goes
    // stale as posts are published; the block is framed as a curated selection.
    expect(prose).not.toMatch(
      /\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+(pieces|posts|essays|articles|stories)\b/i,
    );
  });

  it('links only to posts that exist in the built blog output', () => {
    const hrefs = postLinks().map((a) => a.getAttribute('href'));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      const slug = href.replace(/^\/blog\//, '').replace(/\/$/, '');
      expect(
        existsSync(resolve(DIST, 'blog', slug, 'index.html')),
        `homepage Writing link ${href} should resolve to a built post`,
      ).toBe(true);
    }
  });

  // ── #619 ────────────────────────────────────────────────────────────────
  // The block used to be a hand-typed <ul> that fell two posts behind the
  // collection. These assert it is generated from the collection instead.

  it('lists the ranked posts in homepageRank order', () => {
    const hrefs = postLinks().map((a) => a.getAttribute('href'));

    expect(curatedPosts.every(Boolean), 'a curated slug is not a published post').toBe(true);
    expect(rankedPosts.map((post) => post.slug)).toEqual(EXPECTED_HOMEPAGE_WRITING);
    expect(hrefs).toEqual(EXPECTED_HOMEPAGE_WRITING.map((slug) => `/blog/${slug}/`));
  });

  it('gives each ranked post a unique rank within the cap', () => {
    const ranks = rankedPosts.map((post) => Number(post.data.homepageRank));

    expect(new Set(ranks).size).toBe(ranks.length);
    expect(
      ranks.every((rank) => Number.isInteger(rank) && rank >= 1 && rank <= WRITING_LIST_LIMIT),
    ).toBe(true);
  });

  it('never renders a draft post', () => {
    const draftSlugs = allPosts
      .filter((post) => post.data.draft === 'true')
      .map((post) => `/blog/${post.slug}/`);

    const hrefs = postLinks().map((a) => a.getAttribute('href'));
    for (const draft of draftSlugs) {
      expect(hrefs, `draft ${draft} must not appear on the homepage`).not.toContain(draft);
    }
  });

  it('uses the canonical post title as the link text', () => {
    const expected = curatedPosts;
    const texts = postLinks().map((a) =>
      a.textContent.replace(/→/g, '').replace(/\s+/g, ' ').trim(),
    );

    expect(texts).toEqual(expected.map((post) => post.data.title));
  });

  it('keeps Latest Post chronological rather than featured', () => {
    const latest = [...publishedPosts].sort(
      (a, b) => new Date(b.data.date).getTime() - new Date(a.data.date).getTime(),
    )[0];
    const link = document.querySelector('.blog-callout-link');

    expect(link?.getAttribute('href')).toBe(`/blog/${latest.slug}/`);
    expect(link?.getAttribute('href')).toBe('/blog/my-ai-disclosure-fails-the-build/');
  });

  it('follows the list with a "View all writing" link to /blog/, on the ribbon', () => {
    // The exit closed .writing-list itself until #975, when it joined the
    // Projects and Connect exits on the footer ribbon row. The block still
    // ends with a route to the index; it is a sibling of the list now rather
    // than its last child, which is also what keeps it out of the
    // .writing-list a article-click selector.
    const articles = [...document.querySelectorAll('.writing-list a')];
    expect(articles.length, 'no article links found').toBeGreaterThan(0);
    expect(
      articles.every((a) => a.getAttribute('href') !== '/blog/'),
      '.writing-list still contains the index link — writing_link_clicked will count it',
    ).toBe(true);

    const exit = document.querySelector('[data-panel="about"] .ribbon-exit');
    expect(exit, 'About panel has no .ribbon-exit').not.toBeNull();
    expect(exit.getAttribute('href')).toBe('/blog/');
    expect(exit.textContent.replace(/→/g, '').replace(/\s+/g, ' ').trim()).toBe('View all writing');
    expect(exit.closest('.now-ribbon'), 'the exit is not on the About ribbon').not.toBeNull();
  });
});

// #1629 — all five links are in the HTML at every viewport, and CSS decides
// whether the fifth is rendered. JSDOM evaluates no media queries, so this reads
// the built page in a real browser. Whether the panel has room for what it shows
// is asserted with the panel open, in tests/responsive/home-writing-fifth-link.spec.ts.
describe('homepage Writing list shows the fifth post only where it fits (#1629)', () => {
  let server;
  let port;
  let browser;

  beforeAll(async () => {
    const { chromium } = await import('playwright');
    ({ server, port } = await serveStatic('dist'));
    browser = await chromium.launch();
  });

  afterAll(async () => {
    await browser?.close();
    server?.closeAllConnections?.();
    server?.close();
  });

  it.each(FIFTH_WRITING_LINK_VIEWPORTS)(
    '$width x $height ($layout): fifth link shown is $fifth',
    async ({ width, height, fifth }) => {
      const page = await browser.newPage({ viewport: { width, height } });
      try {
        await page.goto(`http://127.0.0.1:${port}/`);
        const shown = await page
          .locator('.writing-list a')
          .evaluateAll((links) =>
            links.filter((a) => a.getClientRects().length > 0).map((a) => a.getAttribute('href')),
          );
        expect(shown).toEqual(
          EXPECTED_HOMEPAGE_WRITING.slice(0, fifth ? 5 : 4).map((slug) => `/blog/${slug}/`),
        );
      } finally {
        await page.close();
      }
    },
  );
});

// #892 — the homepage Builds grid is hand-authored markup that mirrors the
// projects collection. These guard the two things that can silently drift.
//
// Deliberately NOT pinned: which projects appear. The section is headed
// "Selected Projects" precisely so a project can be left out here while still
// appearing on /projects/, so a test demanding all seven would fight the
// surface's own intent. What is pinned is that whatever subset is shown keeps
// the canonical relative order, and that each row's status matches the
// frontmatter it mirrors.
describe('Homepage Builds grid mirrors the projects collection (#892)', () => {
  const CONTENT = resolve(__dirname, '../src/content/projects');

  function projectFrontmatter() {
    // The collection glob is `**/*.{md,mdx}` — recursive, both extensions. A
    // flat readdir silently drops a nested project, which would make this
    // helper reject a legitimate homepage row as unpublished. Reuse the shared
    // inventory walker rather than re-deriving the traversal here.
    return findFilesRecursively(CONTENT, (filePath) => /\.mdx?$/.test(filePath))
      .map((filePath) => parseFrontmatter(readFileSync(filePath, 'utf-8')))
      .filter((data) => data.draft !== true)
      .sort((a, b) => a.order - b.order);
  }

  function homepageRows() {
    setupDOM(readDistHtml('index.html'));
    const panel = document.querySelector('[data-panel="projects"]');
    return [...panel.querySelectorAll('.project-item')].map((item) => ({
      href: item.querySelector('.p-name-link')?.getAttribute('href'),
      title: item.querySelector('.p-name-link')?.textContent?.replace('→', '').trim(),
      status: item.querySelector('.p-status')?.textContent?.trim(),
    }));
  }

  it('lists a subset of the canonical order, in canonical order', () => {
    const canonical = projectFrontmatter().map((data) => `/projects/${data.slug}/`);
    const shown = homepageRows().map((row) => row.href);

    expect(shown.length, 'the grid should list at least one project').toBeGreaterThan(0);
    for (const href of shown) {
      expect(canonical, `${href} is not a published project`).toContain(href);
    }
    // Subsequence check: omission is allowed, reordering is not.
    const positions = shown.map((href) => canonical.indexOf(href));
    const ascending = [...positions].sort((a, b) => a - b);
    expect(positions, 'homepage rows are out of canonical order').toEqual(ascending);
    expect(new Set(shown).size, 'a project is listed twice').toBe(shown.length);
  });

  it('labels every row with the status from that project’s frontmatter', () => {
    const statusBySlug = Object.fromEntries(
      projectFrontmatter().map((data) => [`/projects/${data.slug}/`, data.status]),
    );
    const rows = homepageRows();
    for (const row of rows) {
      expect(row.status, `${row.href} has no status label`).toBeTruthy();
      expect(row.status, `${row.href} status disagrees with its frontmatter`).toBe(
        statusBySlug[row.href],
      );
    }
    // The whole point of the labels: the grid must not read as uniformly shipped.
    expect(
      new Set(rows.map((r) => r.status)).size,
      'expected mixed lifecycle states',
    ).toBeGreaterThan(1);
  });

  it('keeps status as metadata, not as a control', () => {
    // The paper carries three grammars and they must not blur: underlined or
    // arrowed text navigates, an outlined rectangle is a control, glyph +
    // uppercase text is state. A boxed status pill beside a link reads as a
    // tiny button and is not one (#892).
    setupDOM(readDistHtml('index.html'));
    const panel = document.querySelector('[data-panel="projects"]');
    const statuses = [...panel.querySelectorAll('.p-status')];
    expect(statuses.length).toBeGreaterThan(0);
    for (const status of statuses) {
      expect(status.tagName, 'a status must not be a link or a button').toBe('SPAN');
      expect(
        status.classList.contains('nav-button'),
        'status must not take the control treatment',
      ).toBe(false);
      // Each state carries a marker modifier so the glyph, not just the word,
      // distinguishes it — including ARCHIVED from PAUSED.
      expect(
        status.classList.contains('state-marker'),
        `no state marker on "${status.textContent?.trim()}"`,
      ).toBe(true);
    }
    const modifiers = statuses.map((s) =>
      [...s.classList].find((c) => c.startsWith('state-marker--')),
    );
    expect(new Set(modifiers).size, 'expected distinct state markers').toBeGreaterThan(1);
  });

  it('uses the same lifecycle marker vocabulary on the projects index', () => {
    // One grammar across surfaces (#892): a reader who learns □ PAUSED on the
    // homepage should meet the same mark on /projects/. The index keeps its own
    // position and type — it gains the marker, nothing else.
    setupDOM(readDistHtml('projects/index.html'));
    const kickers = [...document.querySelectorAll('.blog-grid .project-status')];
    expect(kickers.length, 'no marked status kickers on the index').toBeGreaterThan(0);
    for (const kicker of kickers) {
      expect(kicker.classList.contains('post-meta'), 'the index kicker keeps its type').toBe(true);
      expect(kicker.classList.contains('state-marker'), 'the index kicker gains the marker').toBe(
        true,
      );
      expect(kicker.tagName, 'state is metadata, not a control').toBe('P');
    }
    // ARCHIVED and PAUSED must not collapse to the same mark — the whole reason
    // the cored variant exists.
    const byText = Object.fromEntries(
      kickers.map((k) => [
        k.textContent.trim(),
        [...k.classList].find((c) => c.startsWith('state-marker--')) ?? 'state-marker--outline',
      ]),
    );
    if (byText.ARCHIVED && byText.PAUSED) {
      expect(byText.ARCHIVED, 'ARCHIVED and PAUSED share a mark').not.toBe(byText.PAUSED);
    }
  });

  it('offers a route into the projects index, at footer weight', () => {
    setupDOM(readDistHtml('index.html'));
    const panel = document.querySelector('[data-panel="projects"]');
    const exit = panel.querySelector('.ribbon-exit');
    expect(exit, 'no route into /projects/').not.toBeNull();
    expect(exit.getAttribute('href')).toBe('/projects/');
    expect(exit.textContent).toContain('View all projects');
    expect(exit.closest('.ribbon-row'), 'the exit is not on the ribbon row').not.toBeNull();

    // It was a .nav-button until #975 — the outlined paper control the site's
    // grammar reserves for actions. PostHog says this is not an action: over
    // 90 days /projects/ took 1 of its 82 views from this page. It is
    // wayfinding, so it now carries the eyebrow-scale treatment the other two
    // panel exits use, and no button renders on the home grid at all. The
    // privacy notice (#1079, on since #1233) is not part of the grid: it is an
    // aside with its own two buttons, mounted outside the page content.
    expect(exit.classList.contains('nav-button'), 'the exit should not be a button').toBe(false);
    expect(
      [...document.querySelectorAll('.nav-button')].filter(
        (el) => !el.closest('#np-privacy-notice'),
      ).length,
      'no .nav-button should render on the home grid',
    ).toBe(0);
  });
});
