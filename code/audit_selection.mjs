










import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, cur, i, arr) => {
  if (cur.startsWith('--')) acc.push([cur.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, {}));

if (!args.run || !args.facts) {
  console.error('usage: node audit_selection.mjs --run <jsonl> --facts <facts_raw.json> [--cond D]');
  process.exit(2);
}
const COND = String(args.cond || 'D');

const norm = (s) => String(s || '')
  .replace(/[\s。；;，,、!！?？"'“”‘’…·]/g, '')
  .replace(/（管理员ownerId）/g, '');

function variants(text) {
  const base = norm(text);
  
  
  return [...new Set([base, base.replace(/她/g, '我'), base.replace(/他/g, '我'),
    base.replace(/她/g, '他'), base.replace(/他/g, '她')])].filter(Boolean);
}

const facts = JSON.parse(fs.readFileSync(args.facts, 'utf8'));
const rows = fs.readFileSync(args.run, 'utf8').split('\n').filter(Boolean)
  .map((l) => JSON.parse(l))
  .filter((r) => r.cond === COND && r.fact);

if (rows.length && !('memText' in rows[0])) {
  console.error('This run has no memText: it predates the fix. Re-run the harness, or ' +
    're-render the production block for each probe and audit that instead.');
  process.exit(1);
}

let carried = 0, ok = 0, okCarried = 0;
const detail = [];
for (const r of rows) {
  const fact = facts[r.fact - 1];
  const hit = variants(fact.text).some((v) => norm(r.memText).includes(v));
  if (hit) carried++;
  const correct = r.final3 === 1;
  if (correct) ok++;
  if (correct && hit) okCarried++;
  detail.push({ probe: r.probe, carried: hit, correct, recordedSelectedFact: r.selectedFact });
}

console.log(`condition ${COND}: n=${rows.length} carried=${carried} recovered=${ok} ` +
  `recovered&carried=${okCarried} attribution=${carried ? (okCarried / carried * 100).toFixed(1) : 'n/a'}%`);
for (const d of detail) {
  if (d.carried !== Boolean(d.recordedSelectedFact)) {
    console.log(`  mismatch ${d.probe}: carried=${d.carried} selectedFact=${d.recordedSelectedFact}`);
  }
}

const out = path.join(path.dirname(args.run), `selection_audit_${COND}.json`);
fs.writeFileSync(out, JSON.stringify({ cond: COND, carried, ok, okCarried, detail }, null, 1));
console.log('written', out);
