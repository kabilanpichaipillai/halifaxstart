/*
 * #182: architecture rules for frontend/src, checked by `npm run smells` and the frontend-smells
 * CI job. Every rule is a warning: smells are reported (and fixed or justified in
 * docs/smells/frontend-*.csv), never a failed build. Tests and test helpers are left out because
 * they are allowed to reach into mocks and pages.
 */

// The screens and the React pieces they are built from.
const UI = '^src/(pages|components|hooks)/';

module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      comment: 'Modules that import each other, directly or through others, change together.',
      severity: 'warn',
      from: {},
      to: { circular: true },
    },
    {
      name: 'no-orphans',
      comment: 'A module nothing imports is dead code (main.jsx is the entry point).',
      severity: 'warn',
      from: { orphan: true, pathNot: ['^src/main\\.jsx$'] },
      to: {},
    },
    {
      name: 'api-through-index',
      comment:
        'Screens use src/api/index.js, which picks the mock or the real backend ' +
        '(VITE_USE_MOCK_API); importing one of them directly ties the screen to it.',
      severity: 'warn',
      from: { path: '^src/', pathNot: '^src/api/' },
      to: { path: '^src/api/(mock|http)[A-Z]' },
    },
    {
      name: 'api-not-ui',
      comment: 'The API layer serves the screens; it must not depend on them.',
      severity: 'warn',
      from: { path: '^src/api/' },
      to: { path: UI },
    },
    {
      name: 'components-not-pages',
      comment: 'Shared components are used by pages, not the other way round.',
      severity: 'warn',
      from: { path: '^src/components/' },
      to: { path: '^src/pages/' },
    },
    {
      name: 'helpers-are-leaves',
      comment: 'utils, validation and data are plain helpers: no screens, API or session.',
      severity: 'warn',
      from: { path: '^src/(utils|validation|data)/' },
      to: { path: '^src/(pages|components|hooks|api|auth)/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: ['\\.test\\.jsx?$', '^src/test/'] },
    // CSS, images and fonts are imported for their side effects, not as code.
    includeOnly: '^src/.*\\.(js|jsx)$',
    moduleSystems: ['es6'],
  },
};
