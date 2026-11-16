import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import gitlabCodeQuality from './eslint-gitlab-formatter.js';

const ROOT = path.resolve('/builds/group02');

function result(file, messages) {
  return { filePath: path.join(ROOT, 'frontend', file), messages };
}

const UNUSED = { ruleId: 'no-unused-vars', severity: 2, message: "'x' is unused.", line: 4 };

function report(results) {
  return JSON.parse(gitlabCodeQuality(results));
}

describe('ESLint GitLab Code Quality formatter (#161)', () => {
  const previousRoot = process.env.CI_PROJECT_DIR;
  beforeEach(() => {
    process.env.CI_PROJECT_DIR = ROOT;
  });
  afterEach(() => {
    if (previousRoot === undefined) delete process.env.CI_PROJECT_DIR;
    else process.env.CI_PROJECT_DIR = previousRoot;
  });

  it('gives an empty report when there is nothing to say', () => {
    expect(report([result('src/App.jsx', [])])).toEqual([]);
  });

  it('turns a message into a GitLab issue with a repository-relative path', () => {
    const [issue] = report([result('src/pages/Home.jsx', [UNUSED])]);

    expect(issue).toMatchObject({
      check_name: 'no-unused-vars',
      description: "'x' is unused.",
      severity: 'major',
      location: { path: 'frontend/src/pages/Home.jsx', lines: { begin: 4 } },
    });
  });

  it('reports warnings as minor', () => {
    const [issue] = report([result('src/App.jsx', [{ ...UNUSED, severity: 1 }])]);

    expect(issue.severity).toBe('minor');
  });

  it('names parse errors, which have no rule, after ESLint', () => {
    const parseError = { ruleId: null, severity: 2, message: 'Unexpected token', line: 1 };

    expect(report([result('src/App.jsx', [parseError])])[0].check_name).toBe('eslint');
  });

  it('gives each issue a stable, distinct fingerprint', () => {
    const results = [result('src/App.jsx', [UNUSED, { ...UNUSED, line: 9 }])];

    const [first, second] = report(results);

    expect(first.fingerprint).not.toBe(second.fingerprint);
    expect(report(results)[0].fingerprint).toBe(first.fingerprint);
  });
});
