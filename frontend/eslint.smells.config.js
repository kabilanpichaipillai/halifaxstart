import base from './eslint.config.js';
import sonarjs from 'eslint-plugin-sonarjs';

/*
 * #182: the smell rules, on top of the normal lint config. Used by `npm run smells` and the
 * frontend-code-quality / frontend-smells CI jobs, never by `npm run lint`, so a smell is a
 * finding to fix or justify (docs/smells/frontend-*.csv), not a failed build. The thresholds
 * follow the backend's DPy ones where there is one, so both halves are judged the same way.
 * scripts/smell-report.js names each rule's smell (e.g. complexity -> Complex method).
 */

const SOURCE = ['src/**/*.{js,jsx}'];
const TESTS = ['src/**/*.test.{js,jsx}', 'src/test/**'];

export default [
  ...base,
  {
    files: SOURCE,
    ignores: TESTS,
    plugins: { sonarjs },
    rules: {
      // Implementation smells.
      complexity: ['warn', 6],
      'max-lines-per-function': ['warn', { max: 100, skipBlankLines: true, skipComments: true }],
      'max-params': ['warn', 4],
      'max-len': ['warn', { code: 120, ignoreUrls: true, ignoreRegExpLiterals: true }],
      'max-depth': ['warn', 4],
      'no-magic-numbers': [
        'warn',
        { ignore: [-1, 0, 1, 2], ignoreArrayIndexes: true, ignoreDefaultValues: true },
      ],
      'no-empty': 'warn',
      'default-case': 'warn',
      'id-length': ['warn', { min: 1, max: 30, properties: 'never' }],
      'sonarjs/expression-complexity': ['warn', { max: 3 }],
      // Design smells.
      'max-lines': ['warn', { max: 300, skipBlankLines: true, skipComments: true }],
      'sonarjs/no-identical-functions': 'warn',
    },
  },
];
