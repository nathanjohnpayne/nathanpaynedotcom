// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CAL_API_URL,
  CAL_API_VERSION,
  ISSUE_LABEL,
  ISSUE_MARKER,
  ISSUE_TITLE,
  compareTypes,
  driftReport,
  main,
  publicEventTypes,
  readCalTypes,
  readSiteTypes,
} from '../scripts/booking-drift.mjs';

/**
 * The booking drift check (#1575; specs/book-page.md § Keeping it current).
 * Fixtures only: every request goes to a stub, so nothing here reaches
 * Cal.com or GitHub. The event types are invented.
 */

const SITE = [
  { slug: 'short-chat', title: 'Short Chat', description: 'A short one.', durations: [15] },
  { slug: 'long-meal', title: 'Long Meal', description: 'A long one.', durations: [60, 90] },
];

const calEntries = () => [
  {
    slug: 'short-chat',
    title: 'Short Chat',
    description: 'A short one.',
    lengthInMinutes: 15,
    hidden: false,
  },
  {
    slug: 'long-meal',
    title: 'Long Meal',
    description: 'A long one.',
    lengthInMinutes: 60,
    lengthInMinutesOptions: [90, 60],
    hidden: false,
  },
];

/** A hidden event type, obviously fake, whose every string must stay unseen. */
const HIDDEN = {
  id: 999000111,
  slug: 'zz-fake-hidden-slug',
  title: 'ZZ Fake Hidden Title',
  description: 'ZZ fake hidden description',
  lengthInMinutes: 777,
  locations: [{ address: 'ZZ Fake Hidden Address' }],
  hidden: true,
};
const HIDDEN_TRACES = [
  'zz-fake-hidden-slug',
  'ZZ Fake Hidden',
  'ZZ fake hidden',
  '999000111',
  '777',
];

const success = (data) => JSON.stringify({ status: 'success', data });

let siteDir;

beforeAll(() => {
  siteDir = mkdtempSync(join(tmpdir(), 'booking-drift-'));
  for (const entry of SITE) {
    writeFileSync(
      join(siteDir, `${entry.slug}.md`),
      `---\ntitle: "${entry.title}"\nslug: ${entry.slug}\ndescription: "${entry.description}"\ndurations: [${entry.durations.join(', ')}]\nwhere: "Somewhere"\norder: 1\n---\n`,
    );
  }
});

afterAll(() => rmSync(siteDir, { recursive: true, force: true }));

/**
 * Run `main` against a stubbed Cal.com and GitHub. Returns the exit code,
 * everything written to the log and the job summary, and the GitHub calls.
 */
async function run({ cal, argv = ['--issue'], issuePages = [[]], github } = {}) {
  const out = [];
  const calls = [];
  const summary = join(siteDir, `summary-${Math.random().toString(36).slice(2)}.txt`);
  writeFileSync(summary, '');
  const fetchImpl = async (url, init = {}) => {
    if (url === CAL_API_URL) {
      return typeof cal === 'function' ? cal(init) : new Response(cal, { status: 200 });
    }
    const call = { url, method: init.method, body: init.body && JSON.parse(init.body) };
    calls.push(call);
    const custom = github?.(call);
    if (custom) return custom;
    if (init.method === 'POST') return Response.json({ number: 42 }, { status: 201 });
    const page = Number(new URL(url).searchParams.get('page'));
    const headers = page < issuePages.length ? { link: '<x>; rel="next"' } : {};
    return Response.json(issuePages[page - 1], { headers });
  };
  const code = await main({
    argv,
    env: {
      GITHUB_REPOSITORY: 'example/site',
      GITHUB_RUN_ID: '1',
      GITHUB_TOKEN: 'not-a-real-token',
      GITHUB_STEP_SUMMARY: summary,
    },
    fetchImpl,
    siteDir,
    log: (line) => out.push(line),
  });
  return {
    code,
    calls,
    writes: calls.filter((call) => call.method === 'POST'),
    output: `${out.join('\n')}\n${readFileSync(summary, 'utf-8')}`,
  };
}

const drifted = (change) => {
  const entries = calEntries();
  change(entries);
  return success(entries);
};

describe('comparison', () => {
  it('reports in sync and writes nothing to GitHub', async () => {
    const result = await run({ cal: success(calEntries()) });
    expect(result.code).toBe(0);
    expect(result.output).toContain('IN SYNC. Public event types matched: 2.');
    expect(result.calls).toEqual([]);
  });

  it('sends the version header and no Authorization header to Cal.com', async () => {
    let seen;
    await run({
      cal: (init) => {
        seen = init.headers;
        return new Response(success(calEntries()));
      },
    });
    expect(seen['cal-api-version']).toBe(CAL_API_VERSION);
    expect(Object.keys(seen).map((key) => key.toLowerCase())).not.toContain('authorization');
  });

  it('opens an issue with the expected body for a renamed title', async () => {
    const result = await run({
      cal: drifted((entries) => (entries[0].title = 'Shorter Chat')),
    });
    expect(result.code).toBe(0);
    expect(result.writes).toHaveLength(1);
    const [{ url, body }] = result.writes;
    expect(url).toBe('https://api.github.com/repos/example/site/issues');
    expect(body.title).toBe(ISSUE_TITLE);
    expect(body.labels).toEqual([ISSUE_LABEL]);
    expect(body.body).toBe(
      [
        ISSUE_MARKER,
        '## /book/ no longer matches Cal.com',
        '',
        'Mismatches: 1. Cal.com is the source of truth: update `src/content/booking/*.md` as described in [specs/book-page.md § Keeping it current](https://github.com/example/site/blob/main/specs/book-page.md#keeping-it-current), then close this issue.',
        '',
        '```text',
        'slug "short-chat": title differs',
        '  site:    "Short Chat"',
        '  cal.com: "Shorter Chat"',
        '```',
        '',
        '[Workflow run](https://github.com/example/site/actions/runs/1)',
        '',
      ].join('\n'),
    );
  });

  it.each([
    ['description', (e) => (e[0].description = 'Reworded.'), 'description differs'],
    ['single duration', (e) => (e[0].lengthInMinutes = 20), '  cal.com: [20]'],
    ['duration options', (e) => (e[1].lengthInMinutesOptions = [60, 120]), '  cal.com: [60,120]'],
    ['options removed', (e) => (e[1].lengthInMinutesOptions = null), '  cal.com: [60]'],
  ])('reports a changed %s', async (_, change, expected) => {
    const result = await run({ cal: drifted(change) });
    expect(result.code).toBe(0);
    expect(result.writes[0].body.body).toContain(expected);
  });

  it('reports a type that exists only on Cal.com', async () => {
    const result = await run({
      cal: drifted((entries) => entries.push({ ...entries[0], slug: 'new-one' })),
    });
    expect(result.writes[0].body.body).toContain(
      'slug "new-one": public on Cal.com, missing from the site',
    );
  });

  it('reports a type that exists only on the site', async () => {
    const result = await run({ cal: drifted((entries) => entries.pop()) });
    expect(result.writes[0].body.body).toContain(
      'slug "long-meal": on the site, not a public event type on Cal.com',
    );
  });

  it('exits 1 and writes nothing to GitHub without --issue', async () => {
    const result = await run({ argv: [], cal: drifted((entries) => entries.pop()) });
    expect(result.code).toBe(1);
    expect(result.calls).toEqual([]);
  });

  it('ignores the fields the site owns alone, and surrounding space', () => {
    const cal = publicEventTypes(JSON.parse(drifted((e) => (e[0].title = ' Short Chat\n'))));
    expect(compareTypes(SITE, cal)).toEqual([]);
  });
});

describe('hidden event types', () => {
  it.each([
    ['in sync', () => {}],
    ['drifted', (entries) => (entries[0].title = 'Shorter Chat')],
  ])('never surface when the public types are %s', async (_, change) => {
    const result = await run({
      cal: drifted((entries) => {
        change(entries);
        entries.push(HIDDEN, { ...HIDDEN, hidden: undefined }, { ...HIDDEN, hidden: 'false' });
      }),
    });
    expect(result.code).toBe(0);
    const everything = result.output + JSON.stringify(result.calls);
    for (const trace of HIDDEN_TRACES) expect(everything).not.toContain(trace);
    // Control: the same traces are visible once the entry is public.
    const control = await run({ cal: drifted((e) => e.push({ ...HIDDEN, hidden: false })) });
    expect(control.output).toContain(HIDDEN.slug);
  });

  it('are not validated, so a malformed one cannot raise an error about itself', () => {
    const payload = JSON.parse(success([...calEntries(), { hidden: true, slug: 7 }]));
    expect(publicEventTypes(payload)).toHaveLength(2);
  });

  it('never surface through an unreadable response', async () => {
    const bodies = [
      `${success([HIDDEN])}`,
      `{"status":"success","data":[${JSON.stringify(HIDDEN)}`,
      `${HIDDEN.title} is not JSON`,
      JSON.stringify({ status: 'error', error: { message: HIDDEN.title }, data: [HIDDEN] }),
    ];
    const replies = [
      ...bodies.map((body) => () => new Response(body)),
      () => new Response(success([HIDDEN]), { status: 500 }),
      () => {
        throw new TypeError(HIDDEN.title);
      },
    ];
    for (const cal of replies) {
      const result = await run({ cal });
      expect(result.code).toBe(2);
      for (const trace of HIDDEN_TRACES) expect(result.output).not.toContain(trace);
    }
  });
});

describe("couldn't read", () => {
  const without = (field) =>
    drifted((entries) => {
      delete entries[0][field];
    });
  const withValue = (field, value) => drifted((entries) => (entries[0][field] = value));

  it.each([
    ['a non-200 status', () => new Response(success(calEntries()), { status: 401 })],
    ['a 204', () => new Response(null, { status: 204 })],
    [
      'a network failure',
      () => {
        throw new TypeError('fetch failed');
      },
    ],
    [
      'a timeout',
      () => {
        throw new DOMException('timed out', 'TimeoutError');
      },
    ],
    ['malformed JSON', () => new Response('{"status":')],
    ['an HTML page', () => new Response('<!doctype html>')],
    ['null', () => new Response('null')],
    ['a failed status field', () => new Response('{"status":"error","data":[]}')],
    ['data that is not a list', () => new Response('{"status":"success","data":{}}')],
    ['an entry that is not an object', () => new Response(success([null]))],
    ['an empty list', () => new Response(success([]))],
    [
      'no public type',
      () => new Response(success(calEntries().map((e) => ({ ...e, hidden: true })))),
    ],
    ['a missing slug', () => new Response(without('slug'))],
    ['a missing title', () => new Response(without('title'))],
    ['a missing description', () => new Response(without('description'))],
    ['a missing length', () => new Response(without('lengthInMinutes'))],
    ['a length that is a string', () => new Response(withValue('lengthInMinutes', '15'))],
    ['empty length options', () => new Response(withValue('lengthInMinutesOptions', []))],
    ['malformed length options', () => new Response(withValue('lengthInMinutesOptions', 15))],
    ['a repeated slug', () => new Response(withValue('slug', 'long-meal'))],
  ])('is the result of %s, and never "in sync"', async (_, cal) => {
    const result = await run({ cal });
    expect(result.code).toBe(2);
    expect(result.output).toContain("COULDN'T READ");
    expect(result.output).not.toContain('IN SYNC');
    expect(result.calls).toEqual([]);
  });

  it('aborts a request that outlasts the timeout', async () => {
    const hang = (_, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason));
      });
    await expect(readCalTypes(hang, 10)).rejects.toThrow('the request timed out');
  });

  it('is the result of an empty or missing collection', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'booking-drift-empty-'));
    try {
      expect(() => readSiteTypes(empty)).toThrow('empty');
      expect(() => readSiteTypes(join(empty, 'absent'))).toThrow('could not be read');
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it('reads the real booking collection', () => {
    expect(readSiteTypes().length).toBeGreaterThan(0);
  });
});

describe('the drift issue', () => {
  const cal = drifted((entries) => (entries[0].title = 'Shorter Chat'));
  const tracker = (number, extra = {}) => ({
    number,
    body: `${ISSUE_MARKER}\nold`,
    user: { login: 'github-actions[bot]' },
    ...extra,
  });

  it('comments on the open one, found on a later page, instead of opening another', async () => {
    const result = await run({
      cal,
      issuePages: [[tracker(1, { user: { login: 'someone' } })], [tracker(9), tracker(7)]],
    });
    expect(result.code).toBe(0);
    expect(result.writes).toHaveLength(1);
    expect(result.writes[0].url).toBe(
      'https://api.github.com/repos/example/site/issues/7/comments',
    );
    expect(result.writes[0].body.body).toContain('Shorter Chat');
  });

  it('is not matched by title, by a stranger’s marker, or by a pull request', async () => {
    const result = await run({
      cal,
      issuePages: [
        [
          tracker(1, { user: { login: 'someone' } }),
          tracker(2, { body: 'no marker', title: ISSUE_TITLE }),
          tracker(3, { pull_request: {} }),
          tracker(4, { body: null }),
        ],
      ],
    });
    expect(result.writes[0].url).toBe('https://api.github.com/repos/example/site/issues');
  });

  it.each([
    ['the lookup', 'GET'],
    ['the write', 'POST'],
  ])('fails the run when %s fails', async (_, method) => {
    const result = await run({
      cal,
      github: (call) => call.method === method && new Response('nope', { status: 502 }),
    });
    expect(result.code).toBe(3);
    // A failed lookup must not fall through to opening a duplicate.
    expect(result.writes).toHaveLength(method === 'GET' ? 0 : 1);
  });

  it('keeps hostile Cal.com text inert', () => {
    const hostile = `@someone <!-- booking-drift --> \`\`\`\n::error::x ##[error]y <img src=x> ![a](http://e.invalid) \u202e`;
    const report = driftReport(compareTypes(SITE, [{ ...SITE[0], title: hostile }, SITE[1]]));
    expect(report).not.toContain('@');
    expect(report).not.toContain('<');
    expect(report).not.toContain('##[');
    expect(report).not.toContain('\u202e');
    // Only the report's own fence, opened and closed.
    expect(report.match(/```/g)).toHaveLength(2);
    expect(report.split('\n').filter((line) => line.startsWith('::'))).toEqual([]);
  });

  it('stays within GitHub’s body limit', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({
      slug: `type-${i}`,
      title: '@'.repeat(5000),
      description: '@'.repeat(5000),
      durations: [15],
    }));
    const report = driftReport(compareTypes([], many));
    expect(report.length).toBeLessThan(65_536);
    const listed = report.match(/public on Cal\.com/g).length;
    expect(listed).toBeGreaterThan(0);
    expect(report).toContain(`${200 - listed} more not shown.`);
  });
});
