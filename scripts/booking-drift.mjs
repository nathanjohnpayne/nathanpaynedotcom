#!/usr/bin/env node
/**
 * booking-drift.mjs: compare the `booking` collection behind /book/ with the
 * public event types on Cal.com (#1575; specs/book-page.md § Keeping it
 * current). Run weekly by .github/workflows/booking-drift.yml, never by the
 * build, the deploy or `npm test`.
 *
 *   node scripts/booking-drift.mjs           compare and report; writes nothing to GitHub
 *   node scripts/booking-drift.mjs --issue   also open, or comment on, the drift issue
 *
 * The result is one of three: in sync, drifted, or couldn't read. Anything
 * short of a well-formed answer naming at least one public event type is
 * "couldn't read", never "in sync".
 *
 * This repository is public. An event type whose `hidden` is not exactly
 * `false` is dropped before anything reads it, and no message here carries
 * response text, so neither can reach a log, a summary or an issue.
 *
 * Exit codes: 0 in sync (or drift filed with --issue), 1 drifted,
 * 2 couldn't read, 3 the drift issue could not be written.
 */
import { appendFileSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from './lib/parse-frontmatter.mjs';

// No key and no Authorization header: unauthenticated, the endpoint answers
// with the public event types. Without the version header it answers 401.
export const CAL_API_URL = 'https://api.cal.com/v2/event-types?username=nathanpayne';
export const CAL_API_VERSION = '2024-06-14';

export const ISSUE_MARKER = '<!-- booking-drift -->';
export const ISSUE_TITLE = '/book/ has drifted from Cal.com';
export const ISSUE_LABEL = 'audit';
const ISSUE_AUTHOR = 'github-actions[bot]';

const SITE_DIR = resolve(fileURLToPath(new URL('.', import.meta.url)), '../src/content/booking');
const FIELDS = ['title', 'description', 'durations'];
const MAX_VALUE = 500;
// GitHub rejects an issue or comment body over 65,536 characters.
const MAX_LISTING = 60_000;

/** A failure whose message is fixed text, safe to print. */
class Unreadable extends Error {}

const isMinutes = (value) => Number.isInteger(value) && value > 0;
const sortMinutes = (list) => [...new Set(list)].sort((a, b) => a - b);

/**
 * The public event types in a parsed API response. Throws `Unreadable`.
 * Cal.com omits `lengthInMinutesOptions`, or sends null, for an event type
 * with one length, which is then `lengthInMinutes`.
 */
export function publicEventTypes(payload) {
  if (payload?.status !== 'success' || !Array.isArray(payload.data)) {
    throw new Unreadable('the response is not a successful event-type list');
  }
  if (payload.data.some((entry) => entry === null || typeof entry !== 'object')) {
    throw new Unreadable('an entry in the response is not an object');
  }
  // First, before any field is read or validated.
  const visible = payload.data.filter((entry) => entry.hidden === false);
  if (visible.length === 0) throw new Unreadable('the response lists no public event type');

  const types = visible.map((entry) => {
    const { slug, title, description, lengthInMinutes, lengthInMinutesOptions: options } = entry;
    if (typeof slug !== 'string' || slug === '') {
      throw new Unreadable('a public event type has no slug');
    }
    if (typeof title !== 'string' || typeof description !== 'string') {
      throw new Unreadable('a public event type lacks a title or description');
    }
    if (!isMinutes(lengthInMinutes)) {
      throw new Unreadable('a public event type lacks a length');
    }
    const hasOptions = options !== undefined && options !== null;
    if (hasOptions && !(Array.isArray(options) && options.length && options.every(isMinutes))) {
      throw new Unreadable('a public event type has malformed length options');
    }
    return {
      slug,
      title: title.trim(),
      description: description.trim(),
      durations: sortMinutes(hasOptions ? options : [lengthInMinutes]),
    };
  });
  if (new Set(types.map((type) => type.slug)).size !== types.length) {
    throw new Unreadable('two public event types share a slug');
  }
  return types;
}

/** Fetch the public event types. Throws `Unreadable`. */
export async function readCalTypes(fetchImpl = fetch, timeoutMs = 30_000) {
  let status;
  let text;
  try {
    const response = await fetchImpl(CAL_API_URL, {
      headers: { 'cal-api-version': CAL_API_VERSION, accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    status = response.status;
    if (status === 200) text = await response.text();
  } catch (error) {
    // The error's own message is not printed: only which kind it was.
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    throw new Unreadable(timedOut ? 'the request timed out' : 'the request failed');
  }
  if (status !== 200) throw new Unreadable(`Cal.com answered HTTP ${Number(status)}`);
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    // A JSON.parse message quotes its input, so it is not passed on.
    throw new Unreadable('the response is not valid JSON');
  }
  return publicEventTypes(payload);
}

/** The `booking` collection's front matter, as src/content.config.ts reads it. */
export function readSiteTypes(dir = SITE_DIR) {
  let types;
  try {
    types = readdirSync(dir)
      .filter((name) => name.endsWith('.md'))
      .map((name) => {
        const data = parseFrontmatter(readFileSync(join(dir, name), 'utf-8'));
        // parseFrontmatter keeps every scalar a string.
        const durations = data.durations.map(Number);
        if (!data.slug || !durations.length || !durations.every(isMinutes)) throw new Error();
        return {
          slug: data.slug,
          title: data.title.trim(),
          description: data.description.trim(),
          durations: sortMinutes(durations),
        };
      });
  } catch {
    throw new Unreadable('the booking collection could not be read');
  }
  if (types.length === 0) throw new Unreadable('the booking collection is empty');
  return types;
}

/** Every difference between the two sides, by slug, field by field. */
export function compareTypes(site, cal) {
  const siteBySlug = new Map(site.map((type) => [type.slug, type]));
  const calBySlug = new Map(cal.map((type) => [type.slug, type]));
  const slugs = [...new Set([...siteBySlug.keys(), ...calBySlug.keys()])].sort();
  return slugs.flatMap((slug) => {
    const ours = siteBySlug.get(slug);
    const theirs = calBySlug.get(slug);
    if (!ours) return [{ slug, kind: 'only-cal', theirs }];
    if (!theirs) return [{ slug, kind: 'only-site', ours }];
    return FIELDS.filter((field) => JSON.stringify(ours[field]) !== JSON.stringify(theirs[field]))
      .map((field) => ({ slug, kind: 'field', field, ours: ours[field], theirs: theirs[field] }));
  });
}

/**
 * One value as a quoted literal. Cal.com text is untrusted and goes into a
 * GitHub issue: everything that could start a mention, an HTML comment (so a
 * forged marker), a code-fence break, a new line or an Actions log command is
 * written as a \u escape. The report also puts these inside a code fence.
 */
export function literal(value) {
  const clipped =
    typeof value === 'string' && value.length > MAX_VALUE ? `${value.slice(0, MAX_VALUE)}…` : value;
  return JSON.stringify(clipped).replace(
    /[<>@`#&\p{C}\p{Zl}\p{Zp}]/gu,
    (char) =>
      Array.from({ length: char.length }, (_, i) =>
        `\\u${char.charCodeAt(i).toString(16).padStart(4, '0')}`,
      ).join(''),
  );
}

const describeType = (type) => FIELDS.map((field) => `  ${field}: ${literal(type[field])}`);

function describeMismatch(mismatch) {
  const head = `slug ${literal(mismatch.slug)}`;
  if (mismatch.kind === 'only-cal') {
    return [`${head}: public on Cal.com, missing from the site`, ...describeType(mismatch.theirs)];
  }
  if (mismatch.kind === 'only-site') {
    return [`${head}: on the site, not a public event type on Cal.com`, ...describeType(mismatch.ours)];
  }
  return [
    `${head}: ${mismatch.field} differs`,
    `  site:    ${literal(mismatch.ours)}`,
    `  cal.com: ${literal(mismatch.theirs)}`,
  ];
}

/** The Markdown for a drifted result: the issue body, comment and summary. */
export function driftReport(mismatches, { repoUrl, runUrl } = {}) {
  const shown = [];
  let length = 0;
  for (const mismatch of mismatches) {
    const block = describeMismatch(mismatch).join('\n');
    length += block.length + 2;
    if (length > MAX_LISTING) break;
    shown.push(block);
  }
  const omitted = mismatches.length - shown.length;
  const spec = `${repoUrl ? `${repoUrl}/blob/main/` : ''}specs/book-page.md#keeping-it-current`;
  return [
    '## /book/ no longer matches Cal.com',
    '',
    `Mismatches: ${mismatches.length}. Cal.com is the source of truth: update \`src/content/booking/*.md\` as described in [specs/book-page.md § Keeping it current](${spec}), then close this issue.`,
    '',
    '```text',
    shown.join('\n\n'),
    '```',
    ...(omitted > 0 ? ['', `${omitted} more not shown.`] : []),
    ...(runUrl ? ['', `[Workflow run](${runUrl})`] : []),
    '',
  ].join('\n');
}

/**
 * Open the drift issue, or comment on it when one is open. The tracker is the
 * open issue that carries the marker AND was opened by the workflow identity,
 * never one matched by title. A failed lookup throws, so it cannot read as
 * "no issue yet" and open a duplicate.
 */
export async function fileDriftIssue(report, { env, fetchImpl = fetch }) {
  const api = `${env.GITHUB_API_URL || 'https://api.github.com'}/repos/${env.GITHUB_REPOSITORY}`;
  const request = async (url, body) => {
    const response = await fetchImpl(url, {
      method: body ? 'POST' : 'GET',
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${env.GITHUB_TOKEN}`,
        'x-github-api-version': '2022-11-28',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`GitHub answered HTTP ${response.status}`);
    return response;
  };

  const tracked = [];
  for (let page = 1, more = true; more; page += 1) {
    const response = await request(`${api}/issues?state=open&per_page=100&page=${page}`);
    const issues = await response.json();
    if (!Array.isArray(issues)) throw new Error('GitHub did not answer with an issue list');
    tracked.push(
      ...issues.filter(
        (issue) =>
          !issue.pull_request &&
          issue.user?.login === ISSUE_AUTHOR &&
          issue.body?.includes(ISSUE_MARKER),
      ),
    );
    more = /rel="next"/.test(response.headers.get('link') ?? '');
  }

  if (tracked.length > 0) {
    const number = Math.min(...tracked.map((issue) => issue.number));
    await request(`${api}/issues/${number}/comments`, { body: report });
    return { action: 'commented', number };
  }
  const response = await request(`${api}/issues`, {
    title: ISSUE_TITLE,
    body: `${ISSUE_MARKER}\n${report}`,
    labels: [ISSUE_LABEL],
  });
  return { action: 'opened', number: (await response.json()).number };
}

export async function main({
  argv = process.argv.slice(2),
  env = process.env,
  fetchImpl = fetch,
  siteDir = SITE_DIR,
  log = console.log,
} = {}) {
  const unknown = argv.filter((arg) => arg !== '--issue');
  if (unknown.length > 0) throw new Error('usage: booking-drift.mjs [--issue]');
  const publish = (text) => {
    log(text);
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${text}\n`);
  };

  let site;
  let cal;
  try {
    site = readSiteTypes(siteDir);
    cal = await readCalTypes(fetchImpl);
  } catch (error) {
    // Only this script's own messages are printed: any other could quote input.
    const reason = error instanceof Unreadable ? error.message : 'an unexpected error';
    publish(`Booking drift: COULDN'T READ: ${reason}. Nothing was compared.`);
    return 2;
  }

  const mismatches = compareTypes(site, cal);
  if (mismatches.length === 0) {
    publish(`Booking drift: IN SYNC. Public event types matched: ${cal.length}.`);
    return 0;
  }

  const repoUrl = env.GITHUB_REPOSITORY
    ? `${env.GITHUB_SERVER_URL || 'https://github.com'}/${env.GITHUB_REPOSITORY}`
    : undefined;
  const runUrl = repoUrl && env.GITHUB_RUN_ID ? `${repoUrl}/actions/runs/${env.GITHUB_RUN_ID}` : undefined;
  const report = driftReport(mismatches, { repoUrl, runUrl });
  publish(report);
  if (!argv.includes('--issue')) return 1;

  try {
    const { action, number } = await fileDriftIssue(report, { env, fetchImpl });
    publish(`Drift issue #${Number(number)} ${action}.`);
    return 0;
  } catch (error) {
    publish(`Booking drift: the drift issue could not be written (${error.message}).`);
    return 3;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
