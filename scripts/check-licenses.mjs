#!/usr/bin/env node
/**
 * Licence gate: fails if any production dependency is not under a permissive licence.
 *
 * Inkstay is MIT. Copyleft licences (GPL, AGPL, LGPL, SSPL...) need explicit maintainer
 * approval, so this is an allowlist: anything unknown fails until someone looks at it.
 * Dev-only tools (test runners, linters) are not shipped and are not checked here.
 *
 * Usage: node scripts/check-licenses.mjs
 */
import { execFileSync } from 'node:child_process';

const ALLOWED = new Set([
  'MIT',
  'MIT-0',
  'ISC',
  '0BSD',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'Unlicense',
  'OFL-1.1', // fonts
  'Zlib',
]);

/**
 * Packages reviewed by hand. Each entry needs a reason so the decision is auditable.
 * @type {Record<string, string>}
 */
const REVIEWED_EXCEPTIONS = {};

/** Accept an SPDX expression if some OR-branch has only allowed licences. */
function isAllowed(expression) {
  const cleaned = expression.replace(/[()]/g, ' ').trim();
  return cleaned
    .split(/\s+OR\s+/i)
    .some((branch) => branch.split(/\s+AND\s+/i).every((id) => ALLOWED.has(id.trim())));
}

const raw = execFileSync('pnpm', ['licenses', 'list', '--prod', '--json'], { encoding: 'utf8' });
/** @type {Record<string, Array<{ name: string, versions: string[] }>>} */
const byLicence = JSON.parse(raw || '{}');

const problems = [];
let count = 0;
for (const [licence, packages] of Object.entries(byLicence)) {
  for (const pkg of packages) {
    count++;
    if (isAllowed(licence) || pkg.name in REVIEWED_EXCEPTIONS) continue;
    problems.push(`  ${pkg.name}@${pkg.versions.join(', ')} — ${licence}`);
  }
}

if (problems.length > 0) {
  console.error(
    `✘ ${problems.length} production dependenc${problems.length === 1 ? 'y has' : 'ies have'} a licence that is not on the allowlist:\n`,
  );
  console.error(problems.join('\n'));
  console.error(
    '\nCopyleft dependencies need maintainer approval. See CONTRIBUTING.md → "Dependencies".',
  );
  process.exit(1);
}
console.log(`✔ ${count} production dependencies, all under allowed licences.`);
