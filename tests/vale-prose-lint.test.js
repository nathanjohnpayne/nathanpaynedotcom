// @vitest-environment node
//
// This suite drives Node scripts and the site's Markdown processor; it touches
// no DOM. It runs under Node rather than the config's default jsdom because the
// fixture renderer below loads Shiki, and Shiki 4.6+ (pulled in by astro 7.5's
// `shiki@^4.6.1` floor) decodes its inlined Oniguruma WASM with
// `new Blob([...]).stream()`. jsdom replaces the global Blob with one that has
// no `stream()`, so under jsdom the render fails before parsing anything
// ("Failed to parse Markdown file \"undefined\": ... .stream is not a
// function"). Astro itself only ever renders in Node, so this is also the
// environment that matches the build the test speaks for.
import { spawnSync } from 'node:child_process';
import {
  accessSync,
  chmodSync,
  constants,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const pinnedValeVersion = readFileSync('.vale-version', 'utf8').trim();
// Mirrors scripts/lint-prose.mjs: the pinned project-local install, else PATH.
const projectLocalVale = join('node_modules/.cache/vale', pinnedValeVersion, 'vale');
const valeAvailable = (() => {
  const result = spawnSync(
    existsSync(projectLocalVale) ? projectLocalVale : 'vale',
    ['--version'],
    {
      encoding: 'utf8',
    },
  );
  return result.status === 0;
})();

function stubValeArchive(directory, banner = `vale version ${pinnedValeVersion}`) {
  const sourceDirectory = join(directory, 'source');
  mkdirSync(sourceDirectory);
  const fakeVale = join(sourceDirectory, 'vale');
  writeFileSync(fakeVale, `#!/usr/bin/env sh\necho "${banner}"\n`);
  chmodSync(fakeVale, 0o755);
  const archive = join(directory, 'vale.tar.gz');
  expect(spawnSync('tar', ['-czf', archive, '-C', sourceDirectory, 'vale']).status).toBe(0);
  return { archive, checksum: createHash('sha256').update(readFileSync(archive)).digest('hex') };
}

function stubValeOnPath(directory, version) {
  const pathDirectory = join(directory, 'path');
  mkdirSync(pathDirectory);
  const fakeVale = join(pathDirectory, 'vale');
  writeFileSync(
    fakeVale,
    `#!/usr/bin/env sh\nif [ "$1" = "--version" ]; then echo "vale version ${version}"; else echo "{}"; fi\n`,
  );
  chmodSync(fakeVale, 0o755);
  return pathDirectory;
}

describe('Vale configuration', () => {
  it('keeps the style and token-ignore settings in one prose section', () => {
    const configuration = readFileSync('.vale.ini', 'utf8');
    const proseSection = '[*.{md,mdx,yaml,yml}]';

    expect(configuration.split(proseSection)).toHaveLength(2);
    expect(configuration).toContain(`${proseSection}\nBasedOnStyles = CMOS\nTokenIgnores = `);
  });
});

describe('Vale provisioning', () => {
  it('rejects a multiline repository version pin', () => {
    const directory = mkdtempSync(join(process.cwd(), '.ensure-vale-invalid-pin-'));
    try {
      const scriptDirectory = join(directory, 'scripts', 'lib');
      mkdirSync(scriptDirectory, { recursive: true });
      writeFileSync(join(directory, '.vale-version'), '3.18.\n0\n');
      writeFileSync(
        join(scriptDirectory, 'ensure-vale.sh'),
        readFileSync('scripts/lib/ensure-vale.sh', 'utf8'),
      );

      const result = spawnSync('bash', [join(scriptDirectory, 'ensure-vale.sh')], {
        encoding: 'utf8',
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('invalid pinned version');
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it('installs and verifies a pinned CI archive through the test seams', () => {
    const directory = mkdtempSync(join(tmpdir(), 'ensure-vale-test-'));
    try {
      const sourceDirectory = join(directory, 'source');
      const destinationDirectory = join(directory, 'destination');
      mkdirSync(sourceDirectory);
      mkdirSync(destinationDirectory);
      const fakeVale = join(sourceDirectory, 'vale');
      writeFileSync(fakeVale, `#!/usr/bin/env sh\necho "vale version ${pinnedValeVersion}"\n`);
      chmodSync(fakeVale, 0o755);
      const archive = join(directory, 'vale.tar.gz');
      const archived = spawnSync('tar', ['-czf', archive, '-C', sourceDirectory, 'vale'], {
        encoding: 'utf8',
      });
      expect(archived.status).toBe(0);
      const checksum = createHash('sha256').update(readFileSync(archive)).digest('hex');
      const destination = join(destinationDirectory, 'vale');

      const result = spawnSync('bash', ['scripts/lib/ensure-vale.sh', '--ci-only'], {
        encoding: 'utf8',
        env: {
          ...process.env,
          ENSURE_VALE_ARCHIVE_PATH: archive,
          ENSURE_VALE_DEST: destination,
          ENSURE_VALE_MACHINE: 'x86_64',
          ENSURE_VALE_SHA256: checksum,
          ENSURE_VALE_SYSTEM: 'Linux',
          GITHUB_ACTIONS: 'true',
          PATH: `${destinationDirectory}:/usr/bin:/bin`,
        },
      });

      expect(result.status).toBe(0);
      expect(spawnSync(destination, ['--version'], { encoding: 'utf8' }).stdout).toContain(
        pinnedValeVersion,
      );
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it('fails closed when PATH resolves an unpinned Vale version', () => {
    const directory = mkdtempSync(join(tmpdir(), 'ensure-vale-stale-test-'));
    try {
      const staleVale = join(directory, 'vale');
      writeFileSync(staleVale, '#!/usr/bin/env sh\necho "vale version 0.0.0"\n');
      chmodSync(staleVale, 0o755);

      const result = spawnSync('bash', ['scripts/lib/ensure-vale.sh', '--ci-only'], {
        encoding: 'utf8',
        env: {
          ...process.env,
          ENSURE_VALE_ARCHIVE_PATH: '/does/not/exist',
          GITHUB_ACTIONS: 'true',
          PATH: `${directory}:/usr/bin:/bin`,
        },
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`Vale 0.0.0 does not match pinned ${pinnedValeVersion}`);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it('reprovisions a matching but unverified CI binary and owns command resolution', () => {
    const directory = mkdtempSync(join(tmpdir(), 'ensure-vale-provenance-test-'));
    try {
      const sourceDirectory = join(directory, 'source');
      const staleDirectory = join(directory, 'stale');
      const destinationDirectory = join(directory, 'destination');
      mkdirSync(sourceDirectory);
      mkdirSync(staleDirectory);
      mkdirSync(destinationDirectory);
      const verifiedVale = join(sourceDirectory, 'vale');
      writeFileSync(
        verifiedVale,
        `#!/usr/bin/env sh\necho "vale verified version ${pinnedValeVersion}"\n`,
      );
      chmodSync(verifiedVale, 0o755);
      const staleVale = join(staleDirectory, 'vale');
      writeFileSync(
        staleVale,
        `#!/usr/bin/env sh\necho "vale stale version ${pinnedValeVersion}"\n`,
      );
      chmodSync(staleVale, 0o755);
      const archive = join(directory, 'vale.tar.gz');
      expect(spawnSync('tar', ['-czf', archive, '-C', sourceDirectory, 'vale']).status).toBe(0);
      const checksum = createHash('sha256').update(readFileSync(archive)).digest('hex');
      const destination = join(destinationDirectory, 'vale');
      const runtimePath = `${destinationDirectory}:${staleDirectory}:/usr/bin:/bin`;

      const result = spawnSync('bash', ['scripts/lib/ensure-vale.sh', '--ci-only'], {
        encoding: 'utf8',
        env: {
          ...process.env,
          ENSURE_VALE_ARCHIVE_PATH: archive,
          ENSURE_VALE_DEST: destination,
          ENSURE_VALE_MACHINE: 'x86_64',
          ENSURE_VALE_SHA256: checksum,
          ENSURE_VALE_SYSTEM: 'Linux',
          GITHUB_ACTIONS: 'true',
          PATH: runtimePath,
        },
      });

      expect(result.status).toBe(0);
      expect(
        spawnSync('sh', ['-c', 'command -v vale'], {
          encoding: 'utf8',
          env: { ...process.env, PATH: runtimePath },
        }).stdout.trim(),
      ).toBe(destination);
      expect(spawnSync(destination, ['--version'], { encoding: 'utf8' }).stdout).toContain(
        'verified',
      );
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it.each([
    ['Darwin', 'arm64'],
    ['Darwin', 'x86_64'],
    ['Linux', 'x86_64'],
  ])(
    'installs a verified project-local binary on %s %s despite an unpinned PATH Vale',
    (system, machine) => {
      const directory = mkdtempSync(join(tmpdir(), 'ensure-vale-local-test-'));
      try {
        const { archive, checksum } = stubValeArchive(directory);
        const destination = join(directory, 'cache', pinnedValeVersion, 'vale');
        const env = {
          ...process.env,
          ENSURE_VALE_ARCHIVE_PATH: archive,
          ENSURE_VALE_DEST: destination,
          ENSURE_VALE_MACHINE: machine,
          ENSURE_VALE_SHA256: checksum,
          ENSURE_VALE_SYSTEM: system,
          GITHUB_ACTIONS: 'false',
          PATH: `${stubValeOnPath(directory, '0.0.0')}:/usr/bin:/bin`,
        };

        const result = spawnSync('bash', ['scripts/lib/ensure-vale.sh', '--local'], {
          encoding: 'utf8',
          env,
        });

        expect(result.stderr).toBe('');
        expect(result.status).toBe(0);
        expect(spawnSync(destination, ['--version'], { encoding: 'utf8' }).stdout).toContain(
          pinnedValeVersion,
        );

        // A second run finds the verified binary and needs no archive at all.
        const repeated = spawnSync('bash', ['scripts/lib/ensure-vale.sh', '--local'], {
          encoding: 'utf8',
          env: { ...env, ENSURE_VALE_ARCHIVE_PATH: '/does/not/exist' },
        });
        expect(repeated.status).toBe(0);
        expect(repeated.stdout).toContain('already installed');
      } finally {
        rmSync(directory, { force: true, recursive: true });
      }
    },
  );

  it('defaults the project-local install to node_modules/.cache/vale/<version>/vale', () => {
    const directory = mkdtempSync(join(tmpdir(), 'ensure-vale-local-default-'));
    try {
      const scriptDirectory = join(directory, 'scripts', 'lib');
      mkdirSync(scriptDirectory, { recursive: true });
      writeFileSync(join(directory, '.vale-version'), `${pinnedValeVersion}\n`);
      writeFileSync(
        join(scriptDirectory, 'ensure-vale.sh'),
        readFileSync('scripts/lib/ensure-vale.sh', 'utf8'),
      );
      const { archive, checksum } = stubValeArchive(directory);

      const result = spawnSync('bash', [join(scriptDirectory, 'ensure-vale.sh'), '--local'], {
        encoding: 'utf8',
        env: {
          ...process.env,
          ENSURE_VALE_ARCHIVE_PATH: archive,
          ENSURE_VALE_MACHINE: 'arm64',
          ENSURE_VALE_SHA256: checksum,
          ENSURE_VALE_SYSTEM: 'Darwin',
          GITHUB_ACTIONS: 'false',
          PATH: '/usr/bin:/bin',
        },
      });

      expect(result.status).toBe(0);
      const destination = join(directory, 'node_modules/.cache/vale', pinnedValeVersion, 'vale');
      expect(spawnSync(destination, ['--version'], { encoding: 'utf8' }).stdout).toContain(
        pinnedValeVersion,
      );
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it.each([
    ['Darwin', 'arm64'],
    ['Darwin', 'x86_64'],
    ['Linux', 'x86_64'],
  ])(
    'rejects a %s %s archive that does not match the pinned checksum and installs nothing',
    (system, machine) => {
      const directory = mkdtempSync(join(tmpdir(), 'ensure-vale-local-checksum-'));
      try {
        const { archive } = stubValeArchive(directory);
        const destination = join(directory, 'cache', pinnedValeVersion, 'vale');
        const env = { ...process.env };
        delete env.ENSURE_VALE_SHA256;

        const result = spawnSync('bash', ['scripts/lib/ensure-vale.sh', '--local'], {
          encoding: 'utf8',
          env: {
            ...env,
            ENSURE_VALE_ARCHIVE_PATH: archive,
            ENSURE_VALE_DEST: destination,
            ENSURE_VALE_MACHINE: machine,
            ENSURE_VALE_SYSTEM: system,
            GITHUB_ACTIONS: 'false',
            PATH: '/usr/bin:/bin',
          },
        });

        expect(result.status).not.toBe(0);
        expect(existsSync(destination)).toBe(false);
      } finally {
        rmSync(directory, { force: true, recursive: true });
      }
    },
  );

  it('pins one distinct SHA-256 per supported release asset', () => {
    const script = readFileSync('scripts/lib/ensure-vale.sh', 'utf8');
    const pins = [...script.matchAll(/VALE_ASSET="([^"]+)"\n\s+DEFAULT_SHA256="([0-9a-f]{64})"/gu)];

    expect(pins.map((pin) => pin[1])).toEqual(['Linux_64-bit', 'macOS_arm64', 'macOS_64-bit']);
    expect(new Set(pins.map((pin) => pin[2])).size).toBe(3);
  });

  it('removes a project-local binary that does not report the pinned version', () => {
    const directory = mkdtempSync(join(tmpdir(), 'ensure-vale-local-version-'));
    try {
      const { archive, checksum } = stubValeArchive(directory, 'vale version 0.0.0');
      const destination = join(directory, 'cache', pinnedValeVersion, 'vale');

      const result = spawnSync('bash', ['scripts/lib/ensure-vale.sh', '--local'], {
        encoding: 'utf8',
        env: {
          ...process.env,
          ENSURE_VALE_ARCHIVE_PATH: archive,
          ENSURE_VALE_DEST: destination,
          ENSURE_VALE_MACHINE: 'arm64',
          ENSURE_VALE_SHA256: checksum,
          ENSURE_VALE_SYSTEM: 'Darwin',
          GITHUB_ACTIONS: 'false',
          PATH: '/usr/bin:/bin',
        },
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`does not report version ${pinnedValeVersion}`);
      expect(existsSync(destination)).toBe(false);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it('refuses a project-local install on an unsupported platform', () => {
    const result = spawnSync('bash', ['scripts/lib/ensure-vale.sh', '--local'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        ENSURE_VALE_ARCHIVE_PATH: '/does/not/exist',
        ENSURE_VALE_DEST: join(tmpdir(), `ensure-vale-unsupported-${process.pid}`, 'vale'),
        ENSURE_VALE_MACHINE: 'arm64',
        ENSURE_VALE_SYSTEM: 'Linux',
        PATH: '/usr/bin:/bin',
      },
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('--local supports macOS arm64/x86_64 and Linux x86_64 only');
  });

  it('keeps the system-path CI install Linux-only and points macOS at --local', () => {
    const result = spawnSync('bash', ['scripts/lib/ensure-vale.sh', '--ci-only'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        ENSURE_VALE_ARCHIVE_PATH: '/does/not/exist',
        ENSURE_VALE_MACHINE: 'arm64',
        ENSURE_VALE_SYSTEM: 'Darwin',
        GITHUB_ACTIONS: 'true',
        PATH: '/usr/bin:/bin',
      },
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('supports Linux x86_64 only');
    expect(result.stderr).toContain('npm run vale:install');
  });

  it('installs nothing for --ci-only outside CI and names the local install command', () => {
    const result = spawnSync('bash', ['scripts/lib/ensure-vale.sh', '--ci-only'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        ENSURE_VALE_ARCHIVE_PATH: '/does/not/exist',
        GITHUB_ACTIONS: 'false',
        PATH: '/usr/bin:/bin',
      },
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('npm run vale:install');
  });

  it('rejects --ci-only combined with --local', () => {
    const result = spawnSync('bash', ['scripts/lib/ensure-vale.sh', '--ci-only', '--local'], {
      encoding: 'utf8',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('mutually exclusive');
  });
});

describe('Vale binary resolution', () => {
  const lint = (env) =>
    spawnSync(
      process.execPath,
      [
        'scripts/lint-prose.mjs',
        '--output=JSON',
        'tests/fixtures/vale-frontmatter/no-frontmatter.md',
      ],
      { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: 'false', ...env } },
    );
  const projectLocal = (directory, version) => {
    const cache = join(directory, 'cache');
    mkdirSync(join(cache, pinnedValeVersion), { recursive: true });
    const fakeVale = join(cache, pinnedValeVersion, 'vale');
    writeFileSync(
      fakeVale,
      `#!/usr/bin/env sh\nif [ "$1" = "--version" ]; then echo "vale version ${version}"; else echo "{}"; fi\n`,
    );
    chmodSync(fakeVale, 0o755);
    return cache;
  };

  it('prefers the pinned project-local binary over a mismatched Vale on PATH', () => {
    const directory = mkdtempSync(join(tmpdir(), 'vale-resolution-local-'));
    try {
      const result = lint({
        LINT_PROSE_VALE_CACHE_DIR: projectLocal(directory, pinnedValeVersion),
        PATH: `${stubValeOnPath(directory, '9.9.9')}:/usr/bin:/bin`,
      });

      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual({});
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it('runs the project-local binary when PATH has no Vale at all', () => {
    const directory = mkdtempSync(join(tmpdir(), 'vale-resolution-no-path-'));
    try {
      const emptyPath = join(directory, 'empty');
      mkdirSync(emptyPath);
      const result = lint({
        // The stub is a shell script, so PATH keeps /bin and /usr/bin for `sh`.
        LINT_PROSE_VALE_CACHE_DIR: projectLocal(directory, pinnedValeVersion),
        PATH: `${emptyPath}:/usr/bin:/bin`,
      });

      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it('keeps the exact-version check for the project-local binary', () => {
    const directory = mkdtempSync(join(tmpdir(), 'vale-resolution-stale-local-'));
    try {
      const result = lint({
        LINT_PROSE_VALE_CACHE_DIR: projectLocal(directory, '0.0.0'),
        PATH: `${stubValeOnPath(directory, pinnedValeVersion)}:/usr/bin:/bin`,
      });

      expect(result.status).toBe(2);
      expect(result.stderr).toContain(`Vale 0.0.0 does not match pinned ${pinnedValeVersion}`);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it('falls back to PATH when no project-local binary is installed', () => {
    const directory = mkdtempSync(join(tmpdir(), 'vale-resolution-fallback-'));
    try {
      const emptyCache = join(directory, 'cache');
      mkdirSync(emptyCache);
      const matching = lint({
        LINT_PROSE_VALE_CACHE_DIR: emptyCache,
        PATH: `${stubValeOnPath(directory, pinnedValeVersion)}:/usr/bin:/bin`,
      });
      expect(matching.status).toBe(0);

      rmSync(join(directory, 'path'), { force: true, recursive: true });
      const mismatched = lint({
        LINT_PROSE_VALE_CACHE_DIR: emptyCache,
        PATH: `${stubValeOnPath(directory, '9.9.9')}:/usr/bin:/bin`,
      });
      expect(mismatched.status).toBe(2);
      expect(mismatched.stderr).toContain(`Vale 9.9.9 does not match pinned ${pinnedValeVersion}`);
      expect(mismatched.stderr).toContain('npm run vale:install');
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });
});

describe.skipIf(!valeAvailable)('Vale prose lint', () => {
  const frontmatterCases = [
    ['mapping-scalar.md', 2],
    ['quoted-prose.md', 3],
    ['unquoted-prose.md', 3],
    ['short-quoted.md', 3],
    ['tag-style.md', 3],
    ['doubly-nested-leading-blank.md', 5],
    ['folded-sequence.md', 4],
  ];

  it('discovers repo-owned Markdown and excludes mirrors and violation fixtures', () => {
    const result = spawnSync(process.execPath, ['scripts/lint-prose.mjs', '--list-files'], {
      encoding: 'utf8',
    });

    expect(result.status).toBe(0);
    const files = result.stdout.trim().split('\n');
    expect(files).toContain('README.md');
    expect(files).toContain('src/content/blog/perfect-score-wrong-axis.md');
    expect(files).toContain('src/content/skills/technical.yaml');
    for (const propagated of [
      '.github/ISSUE_TEMPLATE/bug_report.md',
      '.github/pull_request_template.md',
      'docs/agents/code-review-requirements.md',
      'docs/agents/decision-records.md',
      'docs/agents/prose-line-wrapping.md',
      'docs/agents/shared-operating-rules.md',
      'docs/agents/worktree-placement.md',
      'scripts/ci/README.md',
      'scripts/gh-projects/README.md',
      'scripts/phase-4b/README.md',
    ]) {
      expect(files).not.toContain(propagated);
    }
    expect(files).not.toContain('tests/fixtures/vale-em-dash/behavior.md');
  });

  it('does not let an untracked draft enter automatic discovery', () => {
    const draft = `tests/.vale-untracked-${process.pid}.md`;
    writeFileSync(draft, 'Draft — prose.\n');
    try {
      const result = spawnSync(process.execPath, ['scripts/lint-prose.mjs', '--list-files'], {
        encoding: 'utf8',
      });

      expect(result.status).toBe(0);
      expect(result.stdout.trim().split('\n')).not.toContain(draft);
    } finally {
      rmSync(draft, { force: true });
    }
  });

  it('excludes an unmarked propagated mirror passed as an absolute path', () => {
    const mirror = join(process.cwd(), '.github/pull_request_template.md');
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', mirror],
      { encoding: 'utf8' },
    );

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({});
  });

  it('retains findings when an explicit path has a dot-slash prefix', () => {
    const fixture = './tests/fixtures/vale-em-dash/behavior.md';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      { encoding: 'utf8' },
    );

    expect(result.status).toBe(1);
    const alerts = JSON.parse(result.stdout)['tests/fixtures/vale-em-dash/behavior.md'].filter(
      (alert) => alert.Check === 'CMOS.EmDash',
    );
    expect(alerts.map((alert) => alert.Line)).toEqual([3, 6, 7, 8]);
  });

  // Unlike every other case here, this one lints the *whole repository*, so its
  // runtime scales with how much prose the repo holds rather than with fixture
  // size — currently ~2MB of Markdown, a quarter of it one audit ledger. That
  // takes ~2.5s locally and tipped past Vitest's 5s default on the slower CI
  // runner (#873). The explicit timeout is generous enough that a regression
  // has to be a real hang, not another few pages of prose.
  it('emits complete machine-readable output for the whole repository', () => {
    const result = spawnSync(process.execPath, ['scripts/lint-prose.mjs', '--output=JSON'], {
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
    });

    expect([0, 1]).toContain(result.status);
    expect(() => JSON.parse(result.stdout)).not.toThrow();
  }, 60_000);

  it.each(frontmatterCases)('reports the known frontmatter violation in %s', (name, line) => {
    const fixture = `tests/fixtures/vale-frontmatter/${name}`;
    accessSync(fixture, constants.R_OK);

    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      { encoding: 'utf8' },
    );

    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report[fixture]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          Check: 'CMOS.EmDash',
          Line: line,
          Origin: 'frontmatter',
          Severity: 'error',
        }),
      ]),
    );
  });

  it('does not confuse a body horizontal rule with another frontmatter block', () => {
    const fixture = 'tests/fixtures/vale-frontmatter/body-horizontal-rule.md';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      {
        encoding: 'utf8',
      },
    );

    expect(result.status).toBe(1);
    const alerts = JSON.parse(result.stdout)[fixture];
    expect(alerts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Check: 'CMOS.EmDash', Line: 9, Severity: 'error' }),
      ]),
    );
  });

  it('keeps an indented delimiter inside a folded frontmatter scalar', () => {
    const fixture = 'tests/fixtures/vale-frontmatter/folded-delimiter.md';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      {
        encoding: 'utf8',
      },
    );

    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)[fixture]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Check: 'CMOS.EmDash', Line: 5, Origin: 'frontmatter' }),
      ]),
    );
  });

  it('fails loudly on unterminated frontmatter', () => {
    const fixture = 'tests/fixtures/vale-frontmatter/unterminated.md';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      {
        encoding: 'utf8',
      },
    );

    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)[fixture]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Check: 'CMOS.Frontmatter', Line: 1, Severity: 'error' }),
      ]),
    );
  });

  it('returns a distinct clean report when a file has no frontmatter', () => {
    const fixture = 'tests/fixtures/vale-frontmatter/no-frontmatter.md';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      {
        encoding: 'utf8',
      },
    );

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({});
  });

  it('lints a missing opening delimiter as Markdown body prose', () => {
    const fixture = 'tests/fixtures/vale-frontmatter/missing-opener.md';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      {
        encoding: 'utf8',
      },
    );

    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)[fixture]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Check: 'CMOS.EmDash', Line: 1, Severity: 'error' }),
      ]),
    );
    expect(JSON.parse(result.stdout)[fixture]).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ Origin: 'frontmatter' })]),
    );
  });

  it('reports heading and table-header capitalization as warnings', () => {
    const fixture = 'tests/fixtures/vale-capitalization/violations.md';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      {
        encoding: 'utf8',
      },
    );

    expect(result.status).toBe(0);
    const alerts = JSON.parse(result.stdout)[fixture];
    expect(alerts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Check: 'CMOS.Titles', Severity: 'warning' }),
        expect.objectContaining({ Check: 'CMOS.Capitalization', Severity: 'warning' }),
      ]),
    );
  });

  it('suppresses only title-case advice on blog body headings, preserving other CMOS rules', () => {
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', 'src/content/blog/autofix-was-the-whole-cost.md'],
      { encoding: 'utf8' },
    );
    expect(result.status).toBe(0);
    expect(
      Object.values(JSON.parse(result.stdout))
        .flat()
        .some((alert) => alert.Check === 'CMOS.Titles'),
    ).toBe(false);
    const other = spawnSync(
      process.execPath,
      [
        'scripts/lint-prose.mjs',
        '--output=JSON',
        'tests/fixtures/vale-capitalization/violations.md',
        'tests/fixtures/vale-em-dash/behavior.md',
      ],
      { encoding: 'utf8' },
    );
    expect(other.status).toBe(1);
    expect(
      Object.values(JSON.parse(other.stdout))
        .flat()
        .map((alert) => alert.Check),
    ).toEqual(expect.arrayContaining(['CMOS.Titles', 'CMOS.Capitalization', 'CMOS.EmDash']));
  });

  it('retains table-header capitalization and em-dash rules in a nested blog path', () => {
    const directory = mkdtempSync(join(process.cwd(), '.vale-blog-surfaces-'));
    try {
      mkdirSync(join(directory, 'scripts'));
      mkdirSync(join(directory, 'styles', 'CMOS'), { recursive: true });
      mkdirSync(join(directory, 'src', 'content', 'blog', 'nested'), { recursive: true });
      writeFileSync(
        join(directory, 'scripts', 'lint-prose.mjs'),
        readFileSync('scripts/lint-prose.mjs'),
      );
      writeFileSync(join(directory, '.vale-version'), readFileSync('.vale-version'));
      writeFileSync(join(directory, '.vale.ini'), readFileSync('.vale.ini'));
      for (const rule of ['Titles', 'Capitalization', 'EmDash'])
        writeFileSync(
          join(directory, 'styles', 'CMOS', rule + '.yml'),
          readFileSync('styles/CMOS/' + rule + '.yml'),
        );
      writeFileSync(
        join(directory, 'src/content/blog/nested/post.md'),
        '## A sentence heading\n\n| lower header | other header |\n| --- | --- |\n| Value | Value |\n\nA sentence — with spaces.\n',
      );
      const result = spawnSync(
        process.execPath,
        [
          join(directory, 'scripts/lint-prose.mjs'),
          '--output=JSON',
          'src/content/blog/nested/post.md',
        ],
        {
          cwd: directory,
          encoding: 'utf8',
          // The copied linter would look for a project-local Vale beside itself.
          env: {
            ...process.env,
            LINT_PROSE_VALE_CACHE_DIR: join(process.cwd(), 'node_modules/.cache/vale'),
          },
        },
      );
      expect(result.status).toBe(1);
      const alerts = Object.values(JSON.parse(result.stdout)).flat();
      expect(alerts.map((a) => a.Check)).toEqual(
        expect.arrayContaining(['CMOS.Capitalization', 'CMOS.EmDash']),
      );
      expect(alerts.some((a) => a.Check === 'CMOS.Titles')).toBe(false);
      expect(readFileSync('styles/CMOS/Titles.yml', 'utf8')).toContain('scope: heading');
      expect(readFileSync('styles/CMOS/Capitalization.yml', 'utf8')).toContain(
        'scope: table.header',
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('allows technical identifiers in otherwise Chicago-cased headings and headers', () => {
    const fixture = 'tests/fixtures/vale-capitalization/technical-identifiers.md';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      {
        encoding: 'utf8',
      },
    );

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({});
  });

  it('is markup-aware, NBSP-aware, entity-aware, and preserves identifier separators', () => {
    const fixture = 'tests/fixtures/vale-em-dash/behavior.md';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      {
        encoding: 'utf8',
      },
    );

    expect(result.status).toBe(1);
    const alerts = JSON.parse(result.stdout)[fixture].filter(
      (alert) => alert.Check === 'CMOS.EmDash',
    );
    expect(alerts.map((alert) => alert.Line)).toEqual([3, 6, 7, 8]);
  });

  it('lints a code fence that a one-line HTML block absorbs, as the site renders it', () => {
    // CommonMark ends a <div> HTML block only at a blank line, so a fence
    // directly under one is raw HTML text, and Astro publishes it as visible
    // prose rather than <pre><code>. Vale 3.24.0 reads it the same way.
    const fixture = 'tests/fixtures/vale-em-dash/html-block-fence.md';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      {
        encoding: 'utf8',
      },
    );

    expect(result.status).toBe(1);
    const alerts = JSON.parse(result.stdout)[fixture].filter(
      (alert) => alert.Check === 'CMOS.EmDash',
    );
    expect(alerts.map((alert) => alert.Line)).toEqual([1, 3]);
  });

  it('lints standalone YAML prose retained from the legacy gate', () => {
    const fixture = 'tests/fixtures/vale-em-dash/standalone.yaml';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      { encoding: 'utf8' },
    );

    expect(result.status).toBe(1);
    const alerts = JSON.parse(result.stdout)[fixture].filter(
      (alert) => alert.Check === 'CMOS.EmDash',
    );
    expect(alerts).toHaveLength(18);
    expect(alerts.map((alert) => alert.Line)).toEqual([
      5, 7, 9, 11, 14, 15, 18, 20, 22, 25, 27, 29, 43, 51, 62, 63, 67, 70,
    ]);
    expect(alerts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Line: 5, Severity: 'error' }),
        expect.objectContaining({ Line: 7, Severity: 'error' }),
        expect.objectContaining({ Line: 9, Severity: 'error' }),
        expect.objectContaining({ Line: 11, Severity: 'error' }),
        expect.objectContaining({ Line: 14, Severity: 'error' }),
        expect.objectContaining({ Line: 15, Severity: 'error' }),
        expect.objectContaining({ Line: 18, Severity: 'error' }),
        expect.objectContaining({ Line: 20, Severity: 'error' }),
        expect.objectContaining({ Line: 22, Severity: 'error' }),
        expect.objectContaining({ Line: 25, Severity: 'error' }),
        expect.objectContaining({ Line: 27, Severity: 'error' }),
        expect.objectContaining({ Line: 29, Severity: 'error' }),
        expect.objectContaining({ Line: 43, Severity: 'error' }),
        expect.objectContaining({ Line: 51, Severity: 'error' }),
        expect.objectContaining({ Line: 62, Severity: 'error' }),
        expect.objectContaining({ Line: 63, Severity: 'error' }),
        expect.objectContaining({ Line: 67, Severity: 'error' }),
        expect.objectContaining({ Line: 70, Severity: 'error' }),
      ]),
    );
  });

  it('lints a multiline quoted scalar at the YAML document root', () => {
    const fixture = 'tests/fixtures/vale-em-dash/root-multiline.yaml';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      { encoding: 'utf8' },
    );

    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)[fixture]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Check: 'CMOS.EmDash', Line: 2, Severity: 'error' }),
      ]),
    );
  });

  it.each([
    'tests/fixtures/vale-em-dash/invalid.yaml',
    'tests/fixtures/vale-em-dash/duplicate-key.yaml',
  ])('fails closed on invalid YAML while preserving Vale findings in %s', (fixture) => {
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      { encoding: 'utf8' },
    );

    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)[fixture]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Check: 'CMOS.EmDash', Line: 1, Severity: 'error' }),
      ]),
    );
  });

  it('applies YAML flow folding before treating line-edge spaces as prose padding', () => {
    const directory = mkdtempSync(join(tmpdir(), 'vale-yaml-line-edge-'));
    const fixture = join(directory, 'line-edge.yaml');
    try {
      writeFileSync(
        fixture,
        [
          'quotedBlank: "word—   ',
          '',
          '  continuation"',
          'plainBlank: word—   ',
          '',
          '  continuation',
          'quotedFold: "word—   ',
          '  continuation"',
          'plainFold: word—   ',
          '  continuation',
          'literalLeading: |',
          '  word',
          '  —next',
          'quotedLeadingBlank: "word',
          '',
          '  —next"',
          'quotedLeadingFold: "word',
          '  —next"',
          'foldedLeadingBlank: >',
          '  word',
          '',
          '  —next',
          'foldedLeading: >',
          '  word',
          '  —next',
          'rightNbsp: "word—\u00a0',
          '',
          '  continuation"',
          'leftNbsp: \u00a0—word',
          'escapedContinuation: "word\\',
          '  —next"',
          'escapedBackslash: "word\\\\',
          '  —next"',
          'emptyDouble: "',
          '  —next"',
          "emptySingle: '",
          "  —next'",
          '',
        ].join('\n'),
      );

      const result = spawnSync(
        process.execPath,
        ['scripts/lint-prose.mjs', '--output=JSON', fixture],
        { encoding: 'utf8' },
      );

      expect(result.status).toBe(1);
      const reportedPath = relative(process.cwd(), fixture);
      const alerts = JSON.parse(result.stdout)[reportedPath].filter(
        (alert) => alert.Check === 'CMOS.EmDash',
      );
      expect(alerts.map((alert) => alert.Line)).toEqual([7, 9, 17, 24, 26, 29, 32, 34, 36]);

      const crlfFixture = join(directory, 'line-edge-crlf.yaml');
      writeFileSync(
        crlfFixture,
        [
          'odd: "word\\',
          '  —next"',
          'even: "word\\\\',
          '  —next"',
          'blank: "word',
          '',
          '  —next"',
          'ordinary: "word',
          '  —next"',
          '',
        ].join('\r\n'),
      );
      const crlfResult = spawnSync(
        process.execPath,
        ['scripts/lint-prose.mjs', '--output=JSON', crlfFixture],
        { encoding: 'utf8' },
      );

      expect(crlfResult.status).toBe(1);
      const crlfReportedPath = relative(process.cwd(), crlfFixture);
      const crlfAlerts = JSON.parse(crlfResult.stdout)[crlfReportedPath].filter(
        (alert) => alert.Check === 'CMOS.EmDash',
      );
      expect(crlfAlerts.map((alert) => alert.Line)).toEqual([3, 8]);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it('reports named and numeric NBSP character references', () => {
    const fixture = 'tests/fixtures/vale-em-dash/entities.md';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      {
        encoding: 'utf8',
      },
    );

    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)[fixture]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Check: 'CMOS.EmDash', Line: 1, Severity: 'error' }),
      ]),
    );
  });

  it('lints MDX prose without treating expressions or JSX attributes as prose', () => {
    const fixture = 'tests/fixtures/vale-em-dash/behavior.mdx';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      {
        encoding: 'utf8',
      },
    );

    expect(result.status).toBe(1);
    const alerts = JSON.parse(result.stdout)[fixture].filter(
      (alert) => alert.Check === 'CMOS.EmDash',
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ Line: 3, Severity: 'error' });
  });

  it('lints YAML values without mistaking mapping syntax or keys for prose padding', () => {
    const fixture = 'tests/fixtures/vale-frontmatter/yaml-structure.md';
    const result = spawnSync(
      process.execPath,
      ['scripts/lint-prose.mjs', '--output=JSON', fixture],
      {
        encoding: 'utf8',
      },
    );

    expect(result.status).toBe(1);
    const alerts = JSON.parse(result.stdout)[fixture].filter(
      (alert) => alert.Check === 'CMOS.EmDash',
    );
    expect(alerts).toHaveLength(2);
    expect(alerts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Line: 2, Origin: 'frontmatter' }),
        expect.objectContaining({ Line: 4, Origin: 'frontmatter' }),
      ]),
    );
  });

  it('rejects autofix flags and leaves the source unchanged', () => {
    const fixture = 'tests/fixtures/vale-em-dash/behavior.md';
    const before = readFileSync(fixture, 'utf8');
    const result = spawnSync(process.execPath, ['scripts/lint-prose.mjs', '--write', fixture], {
      encoding: 'utf8',
    });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('unknown argument: --write');
    expect(readFileSync(fixture, 'utf8')).toBe(before);
  });
});

describe('em dash fixtures as Astro renders them', () => {
  // The fence fixtures differ only in block structure, so that is what the
  // site's own Markdown processor confirms here, with no Vale binary needed:
  // a fence directly under a one-line <div> stays raw HTML text, and a fence
  // after a blank line becomes a code block.
  it('publishes a fence under a one-line HTML block as text, and a separated fence as code', async () => {
    const { createMarkdownProcessor } = await import('@astrojs/markdown-remark');
    const processor = await createMarkdownProcessor();
    const render = async (file) => (await processor.render(readFileSync(file, 'utf8'))).code;

    const absorbed = await render('tests/fixtures/vale-em-dash/html-block-fence.md');
    expect(absorbed).not.toContain('<pre');
    expect(absorbed).toContain('absorbed — text');

    const separated = await render('tests/fixtures/vale-em-dash/behavior.md');
    expect(separated).toMatch(/<pre[^>]*>[\s\S]*fenced — code[\s\S]*<\/pre>/u);
  });
});

describe('Vale availability behavior', () => {
  it('rejects a multiline repository version pin', () => {
    const directory = mkdtempSync(join(process.cwd(), '.lint-prose-invalid-pin-'));
    try {
      const scriptDirectory = join(directory, 'scripts');
      mkdirSync(scriptDirectory);
      writeFileSync(join(directory, '.vale-version'), '3.18.\n0\n');
      const linter = join(scriptDirectory, 'lint-prose.mjs');
      writeFileSync(linter, readFileSync('scripts/lint-prose.mjs', 'utf8'));

      const result = spawnSync(process.execPath, [linter, '--list-files'], {
        encoding: 'utf8',
      });

      expect(result.status).toBe(2);
      expect(result.stderr).toContain('invalid pinned version');
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it('runs when Vale matches the repository pin', () => {
    const directory = mkdtempSync(join(tmpdir(), 'vale-version-match-'));
    try {
      const fakeVale = join(directory, 'vale');
      writeFileSync(
        fakeVale,
        `#!/usr/bin/env sh\nif [ "$1" = "--version" ]; then echo "vale version ${pinnedValeVersion}"; else echo "{}"; fi\n`,
      );
      chmodSync(fakeVale, 0o755);

      const result = spawnSync(
        process.execPath,
        [
          'scripts/lint-prose.mjs',
          '--output=JSON',
          'tests/fixtures/vale-frontmatter/no-frontmatter.md',
        ],
        {
          encoding: 'utf8',
          env: { ...process.env, PATH: `${directory}:/usr/bin:/bin` },
        },
      );

      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual({});
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it('fails closed with a clear message when Vale does not match the repository pin', () => {
    const directory = mkdtempSync(join(tmpdir(), 'vale-version-mismatch-'));
    try {
      const fakeVale = join(directory, 'vale');
      writeFileSync(
        fakeVale,
        '#!/usr/bin/env sh\nif [ "$1" = "--version" ]; then echo "vale version 9.9.9"; else echo "{}"; fi\n',
      );
      chmodSync(fakeVale, 0o755);

      const result = spawnSync(
        process.execPath,
        [
          'scripts/lint-prose.mjs',
          '--output=JSON',
          'tests/fixtures/vale-frontmatter/no-frontmatter.md',
        ],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            LINT_PROSE_VALE_CACHE_DIR: directory,
            PATH: `${directory}:/usr/bin:/bin`,
          },
        },
      );

      expect(result.status).toBe(2);
      expect(result.stderr).toContain(`Vale 9.9.9 does not match pinned ${pinnedValeVersion}`);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it('skips cached prose paths that are deleted only from the working tree', () => {
    const directory = mkdtempSync(join(tmpdir(), 'vale-deleted-path-'));
    const linter = join(process.cwd(), 'scripts/lint-prose.mjs');
    try {
      expect(spawnSync('git', ['init', '--quiet'], { cwd: directory }).status).toBe(0);
      const deleted = join(directory, 'deleted.md');
      writeFileSync(deleted, 'Tracked prose.\n');
      expect(spawnSync('git', ['add', 'deleted.md'], { cwd: directory }).status).toBe(0);
      rmSync(deleted);

      const result = spawnSync(process.execPath, [linter, '--list-files'], {
        cwd: directory,
        encoding: 'utf8',
      });

      expect(result.status).toBe(0);
      expect(result.stdout).toBe('\n');
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it.each([
    ['soft-passes locally', 'false', 0, 'skipping outside CI'],
    ['fails closed in CI', 'true', 2, 'Vale is required in CI'],
  ])('%s when Vale is unavailable', (_name, githubActions, status, message) => {
    const emptyPath = mkdtempSync(join(tmpdir(), 'vale-empty-path-'));
    try {
      const result = spawnSync(
        process.execPath,
        ['scripts/lint-prose.mjs', 'tests/fixtures/vale-frontmatter/no-frontmatter.md'],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            GITHUB_ACTIONS: githubActions,
            LINT_PROSE_VALE_CACHE_DIR: emptyPath,
            PATH: emptyPath,
          },
        },
      );

      expect(result.status).toBe(status);
      expect(result.stderr).toContain(message);
    } finally {
      rmSync(emptyPath, { force: true, recursive: true });
    }
  });

  it('preserves the JSON contract when Vale is unavailable locally', () => {
    const emptyPath = mkdtempSync(join(tmpdir(), 'vale-empty-path-'));
    try {
      const result = spawnSync(
        process.execPath,
        [
          'scripts/lint-prose.mjs',
          '--output=JSON',
          'tests/fixtures/vale-frontmatter/no-frontmatter.md',
        ],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            GITHUB_ACTIONS: 'false',
            LINT_PROSE_VALE_CACHE_DIR: emptyPath,
            PATH: emptyPath,
          },
        },
      );

      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual({});
      expect(result.stderr).toContain('skipping outside CI');
    } finally {
      rmSync(emptyPath, { force: true, recursive: true });
    }
  });
});
