import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GOD_COMPONENT_MODULES,
  HUB_COUPLING,
  cloneSmells,
  cruiseSmells,
  eslintSmells,
  keepTriage,
  parseCsv,
  run,
  summarise,
  toCodeQuality,
  toCsv,
} from './smell-report.js';

// The repository root, and frontend/ inside it (dependency-cruiser's paths are relative to it).
const ROOT = path.resolve('/builds/group02');
const FRONTEND = path.join(ROOT, 'frontend');

function lint(file, messages) {
  return { filePath: path.join(FRONTEND, file), messages };
}

function message(ruleId, text, line = 4) {
  return { ruleId, severity: 1, message: text, line };
}

function folder(name, moduleCount, instability, dependencies = []) {
  return { name, moduleCount, instability, dependencies };
}

function module(source, dependents = 0, dependencies = 0) {
  return {
    source,
    dependents: Array.from({ length: dependents }, (_, i) => `src/d${i}.js`),
    dependencies: Array.from({ length: dependencies }, (_, i) => ({ resolved: `src/m${i}.js` })),
  };
}

function cruise({ violations = [], folders = [], modules = [] } = {}) {
  return { summary: { violations }, folders, modules };
}

function violation(rule, from, to = 'src/api/mockAuthApi.js') {
  return { type: 'dependency', from, to, rule: { severity: 'warn', name: rule } };
}

function smell(changes = {}) {
  return {
    category: 'implementation',
    smell: 'Complex method',
    file: 'frontend/src/api/httpAuthApi.js',
    name: 'request',
    line: 4,
    description: 'too complex',
    source: 'eslint',
    status: 'open',
    justification: '',
    ...changes,
  };
}

describe('ESLint findings (#182)', () => {
  it('names the smell, its category and the function it is in', () => {
    const text = "Async function 'request' has a complexity of 10. Maximum allowed is 6.";
    const results = [lint('src/api/httpAuthApi.js', [message('complexity', text)])];

    expect(eslintSmells(results, ROOT)).toEqual([
      smell({ description: text, name: 'request', line: 4 }),
    ]);
  });

  it.each([
    ['max-lines-per-function', 'implementation', 'Long method'],
    ['max-params', 'implementation', 'Long parameter list'],
    ['max-len', 'implementation', 'Long statement'],
    ['no-magic-numbers', 'implementation', 'Magic number'],
    ['sonarjs/expression-complexity', 'implementation', 'Complex conditional'],
    ['no-empty', 'implementation', 'Empty block'],
    ['default-case', 'implementation', 'Missing default'],
    ['id-length', 'implementation', 'Long identifier'],
    ['max-depth', 'implementation', 'Deep nesting'],
    ['max-lines', 'design', 'Insufficient modularization'],
    ['sonarjs/no-identical-functions', 'design', 'Duplicate abstraction'],
  ])('reports %s as the %s smell %s', (rule, category, name) => {
    const [found] = eslintSmells([lint('src/App.jsx', [message(rule, 'x')])], ROOT);

    expect(found).toMatchObject({ category, smell: name, file: 'frontend/src/App.jsx' });
  });

  it('leaves out ordinary lint problems, which frontend-lint already fails on', () => {
    const results = [lint('src/App.jsx', [message('no-unused-vars', "'x' is unused.")])];

    expect(eslintSmells(results, ROOT)).toEqual([]);
  });

  it('names a smell outside any named function after its module', () => {
    const text = 'File has too many lines (322). Maximum allowed is 300.';
    const [found] = eslintSmells(
      [lint('src/pages/AdminTaskFormPage.jsx', [message('max-lines', text)])],
      ROOT,
    );

    expect(found.name).toBe('AdminTaskFormPage');
  });

  it('calls an unnamed function anonymous', () => {
    const text = 'Arrow function has a complexity of 8. Maximum allowed is 6.';
    const [found] = eslintSmells([lint('src/App.jsx', [message('complexity', text)])], ROOT);

    expect(found.name).toBe('(anonymous)');
  });
});

describe('dependency-cruiser findings (#182)', () => {
  it('reports a broken import rule as a layer violation in the importing module', () => {
    const [found] = cruiseSmells(
      cruise({ violations: [violation('api-through-index', 'src/App.jsx')] }),
      FRONTEND,
      ROOT,
    );

    expect(found).toMatchObject({
      category: 'architecture',
      smell: 'Layer violation',
      file: 'frontend/src/App.jsx',
      name: 'App',
      source: 'dependency-cruiser',
    });
    expect(found.description).toContain('api-through-index');
    expect(found.description).toContain('src/api/mockAuthApi.js');
  });

  it('reports modules in an import cycle as cyclic-dependent modularization', () => {
    const [found] = cruiseSmells(
      cruise({ violations: [violation('no-circular', 'src/a.js', 'src/b.js')] }),
      FRONTEND,
      ROOT,
    );

    expect(found).toMatchObject({ category: 'design', smell: 'Cyclic-dependent modularization' });
  });

  it('reports a module nothing imports as an unutilized abstraction', () => {
    const orphan = {
      type: 'module',
      from: 'src/old.js',
      to: 'src/old.js',
      rule: { name: 'no-orphans' },
    };

    const [found] = cruiseSmells(cruise({ violations: [orphan] }), FRONTEND, ROOT);

    expect(found).toMatchObject({ category: 'design', smell: 'Unutilized abstraction' });
  });

  it.each([
    [GOD_COMPONENT_MODULES, 0],
    [GOD_COMPONENT_MODULES + 1, 1],
  ])('a folder of %i modules is %i god component', (count, expected) => {
    const found = cruiseSmells(
      cruise({ folders: [folder('src/pages', count, 0.8)] }),
      FRONTEND,
      ROOT,
    );

    expect(found.filter((item) => item.smell === 'God component')).toHaveLength(expected);
  });

  it('never calls the whole src folder a god component', () => {
    expect(cruiseSmells(cruise({ folders: [folder('src', 170, 0)] }), FRONTEND, ROOT)).toEqual([]);
  });

  it('reports a folder that depends on a less stable one as an unstable dependency', () => {
    const hooks = folder('src/hooks', 2, 0.2, [{ name: 'src/pages', instability: 0.8 }]);

    const [found] = cruiseSmells(cruise({ folders: [hooks] }), FRONTEND, ROOT);

    expect(found).toMatchObject({
      category: 'architecture',
      smell: 'Unstable dependency',
      file: 'frontend/src/hooks',
      name: 'hooks',
    });
    expect(found.description).toContain('src/pages');
  });

  it('accepts a dependency on an equally or more stable folder', () => {
    const pages = folder('src/pages', 2, 0.8, [
      { name: 'src/api', instability: 0.8 },
      { name: 'src/utils', instability: 0 },
    ]);

    expect(cruiseSmells(cruise({ folders: [pages] }), FRONTEND, ROOT)).toEqual([]);
  });

  it('reports two folders that import each other once, as a cyclic dependency', () => {
    const auth = folder('src/auth', 2, 0.1, [
      { name: 'src/components', instability: 0.1, circular: true },
    ]);
    const components = folder('src/components', 2, 0.1, [
      { name: 'src/auth', instability: 0.1, circular: true },
    ]);

    const found = cruiseSmells(cruise({ folders: [auth, components] }), FRONTEND, ROOT);

    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ category: 'architecture', smell: 'Cyclic dependency' });
    expect(found[0].description).toContain('src/auth');
    expect(found[0].description).toContain('src/components');
  });

  it.each([
    [HUB_COUPLING, HUB_COUPLING, 1],
    [HUB_COUPLING, HUB_COUPLING - 1, 0],
    [HUB_COUPLING - 1, HUB_COUPLING, 0],
  ])('a module used by %i and using %i modules is %i hub', (dependents, dependencies, expected) => {
    const modules = [module('src/api/index.js', dependents, dependencies)];

    const found = cruiseSmells(cruise({ modules }), FRONTEND, ROOT);

    expect(found.filter((item) => item.smell === 'Hub-like modularization')).toHaveLength(expected);
  });

  it('counts only our own modules as a hub module uses, not packages', () => {
    const hub = module('src/api/index.js', HUB_COUPLING, HUB_COUPLING);
    hub.dependencies = hub.dependencies.map((dependency, i) =>
      i ? dependency : { resolved: 'react' },
    );

    expect(cruiseSmells(cruise({ modules: [hub] }), FRONTEND, ROOT)).toEqual([]);
  });
});

describe('jscpd findings (#182)', () => {
  it('reports a copied block as a duplicate abstraction, naming where the copy is', () => {
    const duplicate = {
      firstFile: { name: path.join(FRONTEND, 'src/api/httpAuthApi.js'), start: 16, end: 27 },
      secondFile: { name: path.join(FRONTEND, 'src/api/httpGuideApi.js'), start: 10, end: 21 },
    };

    const [found] = cloneSmells({ duplicates: [duplicate] }, ROOT);

    expect(found).toMatchObject({
      category: 'design',
      smell: 'Duplicate abstraction',
      file: 'frontend/src/api/httpAuthApi.js',
      name: 'httpAuthApi',
      line: 16,
      source: 'jscpd',
    });
    expect(found.description).toBe(
      'Lines 16-27 are copied in frontend/src/api/httpGuideApi.js (lines 10-21).',
    );
  });
});

describe('jscpd paths on Windows (#182)', () => {
  it('drops the \\\\?\\ long-path prefix jscpd puts on absolute Windows paths', () => {
    const long = (file) => `\\\\?\\${path.join(FRONTEND, file)}`;
    const duplicate = {
      firstFile: { name: long('src/api/httpAuthApi.js'), start: 1, end: 9 },
      secondFile: { name: long('src/api/httpGuideApi.js'), start: 1, end: 9 },
    };

    const [found] = cloneSmells({ duplicates: [duplicate] }, ROOT);

    expect(found.file).toBe('frontend/src/api/httpAuthApi.js');
    expect(found.description).toContain('in frontend/src/api/httpGuideApi.js');
  });
});

describe('keeping the triage (#182)', () => {
  it('keeps the status and justification of a smell that is still there, even if it moved', () => {
    const previous = [smell({ line: 90, status: 'justified', justification: 'Mock API' })];

    const [kept] = keepTriage([smell({ line: 4 })], previous);

    expect(kept).toMatchObject({ line: 4, status: 'justified', justification: 'Mock API' });
  });

  it('marks a new smell open', () => {
    const previous = [smell({ name: 'other', status: 'justified', justification: 'x' })];

    expect(keepTriage([smell()], previous)[0]).toMatchObject({ status: 'open', justification: '' });
  });

  it('matches several smells of one kind in one function in order', () => {
    const previous = [
      smell({ smell: 'Magic number', status: 'justified', justification: 'HTTP status' }),
      smell({ smell: 'Magic number', status: 'fixed (abc1234)', justification: 'named' }),
    ];
    const found = [
      smell({ smell: 'Magic number' }),
      smell({ smell: 'Magic number' }),
      smell({ smell: 'Magic number' }),
    ];

    expect(keepTriage(found, previous).map((item) => item.status)).toEqual([
      'justified',
      'fixed (abc1234)',
      'open',
    ]);
  });
});

describe('CSV (#182)', () => {
  it('writes the backend reports columns, quoting commas, quotes and line breaks', () => {
    const csv = toCsv([smell({ description: 'a, "b"\nc' })]);

    expect(csv.split('\n')[0]).toBe(
      'smell,file,class_or_function,line,description,status,justification',
    );
    expect(csv).toContain('"a, ""b""\nc"');
  });

  it('reads back what it writes', () => {
    const rows = [smell({ description: 'a, "b"\nc', justification: 'kept, on purpose' })];

    expect(parseCsv(toCsv(rows))).toEqual([
      {
        smell: 'Complex method',
        file: 'frontend/src/api/httpAuthApi.js',
        class_or_function: 'request',
        line: '4',
        description: 'a, "b"\nc',
        status: 'open',
        justification: 'kept, on purpose',
      },
    ]);
  });

  it('reads a report checked out with CRLF line endings the same', () => {
    const rows = [smell(), smell({ name: 'other' })];

    expect(parseCsv(toCsv(rows).replaceAll('\n', '\r\n'))).toEqual(parseCsv(toCsv(rows)));
  });

  it('reads an empty report as no rows', () => {
    expect(parseCsv('')).toEqual([]);
  });
});

describe('GitLab Code Quality and the job log (#182)', () => {
  it('leaves ESLint findings to the frontend-code-quality job', () => {
    expect(toCodeQuality([smell()])).toEqual([]);
  });

  it('turns other findings into minor issues with a stable fingerprint', () => {
    const cycle = smell({
      category: 'architecture',
      smell: 'Cyclic dependency',
      source: 'dependency-cruiser',
    });

    const [issue] = toCodeQuality([cycle]);

    expect(issue).toMatchObject({
      check_name: 'Cyclic dependency',
      description: 'Cyclic dependency: too complex',
      severity: 'minor',
      location: { path: 'frontend/src/api/httpAuthApi.js', lines: { begin: 4 } },
    });
    expect(toCodeQuality([cycle])[0].fingerprint).toBe(issue.fingerprint);
  });

  it('counts the smells per category and kind', () => {
    const found = [smell(), smell(), smell({ category: 'design', smell: 'Duplicate abstraction' })];

    expect(summarise(found)).toBe(
      [
        'architecture: 0',
        'design: 1',
        '  Duplicate abstraction: 1',
        'implementation: 2',
        '  Complex method: 2',
      ].join('\n'),
    );
  });
});

describe('the report command (#182)', () => {
  function scanOutput(dir) {
    const text = "Function 'request' has a complexity of 10. Maximum allowed is 6.";
    writeFileSync(
      path.join(dir, 'eslint.json'),
      JSON.stringify([lint('src/api/httpAuthApi.js', [message('complexity', text)])]),
    );
    writeFileSync(path.join(dir, 'depcruise.json'), JSON.stringify(cruise()));
    mkdirSync(path.join(dir, 'jscpd'));
    writeFileSync(path.join(dir, 'jscpd', 'jscpd-report.json'), JSON.stringify({ duplicates: [] }));
  }

  it('writes one CSV per category and keeps the triage already in them', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'smells-'));
    scanOutput(dir);
    const triaged = smell({
      description: 'old',
      status: 'justified',
      justification: 'API retry loop',
    });
    writeFileSync(path.join(dir, 'frontend-implementation-smells.csv'), toCsv([triaged]));

    const found = run({ scanDir: dir, csvDir: dir, frontendDir: FRONTEND, root: ROOT });

    const rows = parseCsv(
      readFileSync(path.join(dir, 'frontend-implementation-smells.csv'), 'utf8'),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'justified', justification: 'API retry loop' });
    expect(parseCsv(readFileSync(path.join(dir, 'frontend-design-smells.csv'), 'utf8'))).toEqual(
      [],
    );
    expect(
      parseCsv(readFileSync(path.join(dir, 'frontend-architecture-smells.csv'), 'utf8')),
    ).toEqual([]);
    expect(found).toHaveLength(1);
  });
});
