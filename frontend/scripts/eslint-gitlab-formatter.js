import { createHash } from 'node:crypto';
import path from 'node:path';

/*
 * #161: ESLint results as a GitLab Code Quality report, so pipelines and merge requests show them.
 * ESLint 9 has no GitLab formatter of its own, so CI runs
 *   eslint . --format ./scripts/eslint-gitlab-formatter.js
 * Paths are relative to the repository root (CI_PROJECT_DIR in CI), which is what GitLab expects.
 */

const SEVERITY = { 1: 'minor', 2: 'major' };

function fingerprint(...parts) {
  return createHash('md5').update(parts.join(':')).digest('hex');
}

export default function gitlabCodeQuality(results) {
  const root = process.env.CI_PROJECT_DIR ?? path.resolve('..');
  const issues = results.flatMap(({ filePath, messages }) => {
    const file = path.relative(root, filePath).split(path.sep).join('/');
    return messages.map(({ ruleId, severity, message, line = 1 }) => ({
      description: message,
      // Parse errors have no rule.
      check_name: ruleId ?? 'eslint',
      fingerprint: fingerprint(file, ruleId, line, message),
      severity: SEVERITY[severity] ?? 'info',
      location: { path: file, lines: { begin: line } },
    }));
  });
  return JSON.stringify(issues, null, 2);
}
