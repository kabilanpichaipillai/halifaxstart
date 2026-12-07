import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/*
 * #182: the frontend's smell reports. There is no DPy for JavaScript, so three tools scan
 * frontend/src (`npm run smells:scan`) and this script names what they find with DPy's smell
 * names, so the frontend and backend reports (docs/smells/) read the same way:
 *   - ESLint (eslint.smells.config.js): implementation smells and oversized modules
 *   - dependency-cruiser (.dependency-cruiser.cjs): architecture rules, cycles, folder stability
 *   - jscpd (.jscpd.json): copy-pasted code
 *
 * Usage, from frontend/:
 *   node scripts/smell-report.js smells-out [--csv-dir DIR] [--codequality FILE]
 * It writes frontend-{architecture,design,implementation}-smells.csv to DIR (default: the scan
 * folder), keeping the status and justification already in those files, prints a count per
 * category and smell, and optionally writes a GitLab Code Quality report. Node built-ins only.
 */

// A folder with more modules than this does too much (DPy: a component with more than 30 classes).
export const GOD_COMPONENT_MODULES = 30;
// A module used by at least this many modules that also uses at least this many is a hub.
export const HUB_COUPLING = 10;
export const CATEGORIES = ['architecture', 'design', 'implementation'];

const COLUMNS = [
  'smell',
  'file',
  'class_or_function',
  'line',
  'description',
  'status',
  'justification',
];

const ESLINT_SMELLS = {
  complexity: ['implementation', 'Complex method'],
  'max-lines-per-function': ['implementation', 'Long method'],
  'max-params': ['implementation', 'Long parameter list'],
  'max-len': ['implementation', 'Long statement'],
  'no-magic-numbers': ['implementation', 'Magic number'],
  'sonarjs/expression-complexity': ['implementation', 'Complex conditional'],
  'no-empty': ['implementation', 'Empty block'],
  'default-case': ['implementation', 'Missing default'],
  'id-length': ['implementation', 'Long identifier'],
  'max-depth': ['implementation', 'Deep nesting'],
  'max-lines': ['design', 'Insufficient modularization'],
  'sonarjs/no-identical-functions': ['design', 'Duplicate abstraction'],
};
// Rules whose message names the function ("Function 'request' has ..."); the others are named
// after their module, like DPy's module-level smells.
const FUNCTION_RULES = new Set(['complexity', 'max-lines-per-function', 'max-params']);
const FUNCTION_NAME = /(?:function|method) '([^']+)'/i;

const CRUISE_SMELLS = {
  'no-circular': ['design', 'Cyclic-dependent modularization'],
  'no-orphans': ['design', 'Unutilized abstraction'],
};
// Every other dependency-cruiser rule is about which folder may import which.
const LAYER_VIOLATION = ['architecture', 'Layer violation'];

// On Windows jscpd starts absolute paths with the long-path prefix \\?\, which path.relative
// can't handle.
const LONG_PATH_PREFIX = /^\\\\\?\\/;

function repoPath(file, root) {
  return path.relative(root, file.replace(LONG_PATH_PREFIX, '')).split(path.sep).join('/');
}

function moduleName(file) {
  return path.basename(file, path.extname(file));
}

function found(category, smell, file, fields) {
  const { name = moduleName(file), line = 1, description, source } = fields;
  return {
    category,
    smell,
    file,
    name,
    line,
    description,
    source,
    status: 'open',
    justification: '',
  };
}

// ---------- ESLint ----------

function functionName(ruleId, text, file) {
  if (!FUNCTION_RULES.has(ruleId)) return moduleName(file);
  return FUNCTION_NAME.exec(text)?.[1] ?? '(anonymous)';
}

export function eslintSmells(results, root) {
  return results.flatMap(({ filePath, messages }) => {
    const file = repoPath(filePath, root);
    return messages
      .filter(({ ruleId }) => ruleId in ESLINT_SMELLS)
      .map(({ ruleId, message, line = 1 }) => {
        const [category, smell] = ESLINT_SMELLS[ruleId];
        const name = functionName(ruleId, message, file);
        return found(category, smell, file, { name, line, description: message, source: 'eslint' });
      });
  });
}

// ---------- dependency-cruiser ----------

function ruleDescription(rule, to) {
  if (rule === 'no-orphans') return 'Nothing imports this module (rule no-orphans).';
  if (rule === 'no-circular') return `Is in an import cycle through ${to} (rule no-circular).`;
  return `Imports ${to} (rule ${rule}).`;
}

function violationSmells(violations, inRepo) {
  return violations.map(({ from, to, rule }) => {
    const [category, smell] = CRUISE_SMELLS[rule.name] ?? LAYER_VIOLATION;
    const description = ruleDescription(rule.name, to);
    return found(category, smell, inRepo(from), { description, source: 'dependency-cruiser' });
  });
}

function godComponent(folder, inRepo) {
  const description = `${folder.moduleCount} modules (more than ${GOD_COMPONENT_MODULES}).`;
  return found('architecture', 'God component', inRepo(folder.name), {
    description,
    source: 'dependency-cruiser',
  });
}

function unstableDependencies(folder, inRepo) {
  return (folder.dependencies ?? [])
    .filter((dependency) => dependency.instability > folder.instability)
    .map((dependency) => {
      const description =
        `Depends on ${dependency.name} (instability ${dependency.instability.toFixed(2)}), ` +
        `which is less stable than this folder (${folder.instability.toFixed(2)}).`;
      return found('architecture', 'Unstable dependency', inRepo(folder.name), {
        description,
        source: 'dependency-cruiser',
      });
    });
}

function folderCycles(folders, inRepo) {
  const pairs = new Set();
  for (const folder of folders) {
    for (const dependency of folder.dependencies ?? []) {
      if (dependency.circular) pairs.add([folder.name, dependency.name].sort().join('|'));
    }
  }
  return [...pairs].map((pair) => {
    const [first, second] = pair.split('|');
    const description = `${first} and ${second} import each other.`;
    return found('architecture', 'Cyclic dependency', inRepo(first), {
      description,
      source: 'dependency-cruiser',
    });
  });
}

function folderSmells(folders, inRepo) {
  // "src" is the whole app, not a component.
  const components = folders.filter((folder) => folder.name !== 'src');
  return [
    ...components
      .filter((f) => f.moduleCount > GOD_COMPONENT_MODULES)
      .map((f) => godComponent(f, inRepo)),
    ...components.flatMap((folder) => unstableDependencies(folder, inRepo)),
    ...folderCycles(components, inRepo),
  ];
}

function hubSmells(modules, inRepo) {
  return modules.flatMap(({ source, dependents, dependencies }) => {
    // Our own modules only: packages such as react are not part of our structure.
    const uses = dependencies.filter((dependency) => dependency.resolved.startsWith('src/')).length;
    if (dependents.length < HUB_COUPLING || uses < HUB_COUPLING) return [];
    const description = `Used by ${dependents.length} modules and uses ${uses} (${HUB_COUPLING} or more each).`;
    return [
      found('design', 'Hub-like modularization', inRepo(source), {
        description,
        source: 'dependency-cruiser',
      }),
    ];
  });
}

export function cruiseSmells(cruise, frontendDir, root) {
  const inRepo = (file) => repoPath(path.resolve(frontendDir, file), root);
  return [
    ...violationSmells(cruise.summary.violations, inRepo),
    ...folderSmells(cruise.folders ?? [], inRepo),
    ...hubSmells(cruise.modules ?? [], inRepo),
  ];
}

// ---------- jscpd ----------

export function cloneSmells(report, root) {
  return report.duplicates.map(({ firstFile, secondFile }) => {
    const file = repoPath(firstFile.name, root);
    const copy = repoPath(secondFile.name, root);
    const description =
      `Lines ${firstFile.start}-${firstFile.end} are copied in ${copy} ` +
      `(lines ${secondFile.start}-${secondFile.end}).`;
    return found('design', 'Duplicate abstraction', file, {
      line: firstFile.start,
      description,
      source: 'jscpd',
    });
  });
}

// ---------- keeping the triage between runs ----------

const triageKey = ({ smell, file, name }) => `${smell}|${file}|${name}`;

/** Each smell takes the status and justification of the same smell (kind, file, function) in the
 * last report, matched in order when one function has several; the line may have moved. */
export function keepTriage(smells, previous) {
  const earlier = new Map();
  for (const item of previous) {
    const key = triageKey(item);
    earlier.set(key, [...(earlier.get(key) ?? []), item]);
  }
  return smells.map((item) => {
    const match = earlier.get(triageKey(item))?.shift();
    return match ? { ...item, status: match.status, justification: match.justification } : item;
  });
}

// ---------- CSV ----------

function csvField(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(smells) {
  const rows = smells.map((item) =>
    [item.smell, item.file, item.name, item.line, item.description, item.status, item.justification]
      .map(csvField)
      .join(','),
  );
  return [COLUMNS.join(','), ...rows].join('\n') + '\n';
}

// One field (quoted ones may hold commas, quotes and line breaks) and what ends it. \r\n ends a
// record too, so a file checked out with CRLF line endings reads the same.
const CSV_FIELD = /("(?:[^"]|"")*"|[^,\r\n]*)(,|\r?\n|$)/g;

function unquote(field) {
  return field.startsWith('"') ? field.slice(1, -1).replaceAll('""', '"') : field;
}

function csvRecords(text) {
  const records = [];
  let record = [];
  for (const [, field, end] of text.matchAll(CSV_FIELD)) {
    record.push(unquote(field));
    if (end !== ',') [records[records.length], record] = [record, []];
    if (end === '') break;
  }
  // A blank line (e.g. after the last record) is not a record.
  return records.filter((fields) => fields.length > 1 || fields[0] !== '');
}

export function parseCsv(text) {
  const [header, ...rows] = csvRecords(text);
  if (!header) return [];
  return rows.map((fields) =>
    Object.fromEntries(header.map((column, i) => [column, fields[i] ?? ''])),
  );
}

function fromRow(row) {
  return { ...row, name: row.class_or_function, line: Number(row.line) };
}

// ---------- GitLab Code Quality and the job log ----------

function fingerprint(...parts) {
  return createHash('md5').update(parts.join(':')).digest('hex');
}

/** ESLint's findings are already in frontend-code-quality's report, so only the other tools'. */
export function toCodeQuality(smells) {
  return smells
    .filter((item) => item.source !== 'eslint')
    .map((item) => ({
      description: `${item.smell}: ${item.description}`,
      check_name: item.smell,
      fingerprint: fingerprint(item.file, item.smell, item.name, item.description),
      severity: 'minor',
      location: { path: item.file, lines: { begin: item.line } },
    }));
}

function countBy(items, key) {
  const counts = new Map();
  for (const item of items) counts.set(item[key], (counts.get(item[key]) ?? 0) + 1);
  return [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
}

export function summarise(smells) {
  return CATEGORIES.flatMap((category) => {
    const inCategory = smells.filter((item) => item.category === category);
    const kinds = countBy(inCategory, 'smell').map(([smell, count]) => `  ${smell}: ${count}`);
    return [`${category}: ${inCategory.length}`, ...kinds];
  }).join('\n');
}

// ---------- the command ----------

function readJson(file) {
  if (!existsSync(file)) throw new Error(`${file} is missing: did the scan run?`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

function byLocation(a, b) {
  return a.file.localeCompare(b.file) || a.line - b.line || a.smell.localeCompare(b.smell);
}

function writeCategory(smells, category, csvDir) {
  const file = path.join(csvDir, `frontend-${category}-smells.csv`);
  const previous = existsSync(file) ? parseCsv(readFileSync(file, 'utf8')).map(fromRow) : [];
  const kept = keepTriage(
    smells.filter((item) => item.category === category),
    previous,
  );
  writeFileSync(file, toCsv(kept));
  return kept;
}

/** Reads the scan in `scanDir`, writes the three CSVs to `csvDir` and returns every smell. */
export function run({ scanDir, csvDir, frontendDir, root }) {
  const smells = [
    ...eslintSmells(readJson(path.join(scanDir, 'eslint.json')), root),
    ...cruiseSmells(readJson(path.join(scanDir, 'depcruise.json')), frontendDir, root),
    ...cloneSmells(readJson(path.join(scanDir, 'jscpd', 'jscpd-report.json')), root),
  ].sort(byLocation);
  mkdirSync(csvDir, { recursive: true });
  return CATEGORIES.flatMap((category) => writeCategory(smells, category, csvDir));
}

function option(args, name) {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

function main(args) {
  const [scanDir] = args;
  const root = process.env.CI_PROJECT_DIR ?? path.resolve('..');
  const csvDir = option(args, '--csv-dir') ?? scanDir;
  const smells = run({ scanDir, csvDir, frontendDir: process.cwd(), root });
  const codeQuality = option(args, '--codequality');
  if (codeQuality) writeFileSync(codeQuality, JSON.stringify(toCodeQuality(smells), null, 2));
  console.log(summarise(smells));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    // A broken scan must not look like "no smells".
    console.error(error.message);
    process.exitCode = 1;
  }
}
