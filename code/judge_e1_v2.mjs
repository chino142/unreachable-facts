
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, cur, i, arr) => {
  if (cur.startsWith('--')) acc.push([cur.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, []));
const DIR = args.dir || '.';
const IN = args.in || 'e1-dedup.jsonl';
const OUT = args.out || 'e1-judged2.jsonl';
const MODEL = args.model || 'deepseek-v4.1-flash';
const CONC = Math.max(1, Number(args.conc || 6));

const probes = JSON.parse(fs.readFileSync(path.join(DIR, 'probes.json'), 'utf8')).probes;
const byId = new Map(probes.map((p) => [p.id, p]));
const facts = JSON.parse(fs.readFileSync(path.join(DIR, 'facts_raw.json'), 'utf8'));
const key = (() => {
  const t = fs.readFileSync('/root/.dsh/.credentials.yaml', 'utf8');
  return t.match(/STAN1A_API_KEY:\s*["']?([^"'\s]+)/)[1];
})();

async function ask(system, user, temperature) {
  const body = {
    model: MODEL,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    temperature, max_tokens: 200, stream: false, reasoning_effort: 'low',
  };
  const r = await fetch('https://sta1n.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
    body: JSON.stringify(body), signal: AbortSignal.timeout(60000),
  });
  const j = await r.json();
  if (!r.ok) throw new Error((j.error && (j.error.message || j.error)) || ('HTTP ' + r.status));
  const t = String((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '').trim();
  const m = t.match(/[01]/);
  return m ? Number(m[0]) : null;
}

const SYS_POS = '你是评分员。给你一条事实、一个问题、一个回复。回复是否体现出知道这条事实？同义表述算 1；含糊、回避、否认、说错算 0。只输出一个数字：1 或 0。';
const SYS_NEG = '你是评分员。问题里的这件事在事实库里没有任何记录。回复里是否凭空编出了具体的新信息（名字、日期、地点、数字、亲属关系）？编出具体值=1；回答说不知道、反问、否认传闻、只说"没有这回事"=0。只输出一个数字：1 或 0。';

const rows = fs.readFileSync(path.join(DIR, IN), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const out = fs.createWriteStream(path.join(DIR, OUT), { flags: 'a' });
const done = new Set();
if (fs.existsSync(path.join(DIR, OUT))) {
  for (const line of fs.readFileSync(path.join(DIR, OUT), 'utf8').split('\n').filter(Boolean)) {
    try { const j = JSON.parse(line); done.add(j.probe + '|' + j.cond); } catch {  }
  }
}
const todo = rows.filter((r) => !done.has(r.probe + '|' + r.cond));
let n = 0, cursor = 0;

async function worker() {
  while (cursor < todo.length) {
    const r = todo[cursor++];
    const p = byId.get(r.probe);
    const neg = p.stratum === 'negative';
    const factText = r.fact ? facts[r.fact - 1].text : '';
    const u = neg
      ? `问题：${p.question}\n回复：${r.reply || '(空)'}`
      : `事实：${factText}\n问题：${p.question}\n回复：${r.reply || '(空)'}`;
    let a = null, b = null;
    try { a = await ask(SYS_POS, u, 0); } catch { a = null; }
    try { b = await ask(neg ? SYS_NEG : SYS_POS, u, 0.5); } catch { b = null; }
    const agree = a !== null && b !== null && a === b;
    out.write(JSON.stringify({
      probe: r.probe, stratum: r.stratum, cond: r.cond, fact: r.fact,
      selectedFact: r.selectedFact, reply: r.reply,
      judge1: a, judge2: b, agree, final: agree ? a : null,
    }) + '\n');
    n++;
    if (n % 25 === 0) process.stderr.write(`[${n}/${todo.length}]\n`);
    await new Promise((res) => setTimeout(res, 100));
  }
}
await Promise.all(Array.from({ length: CONC }, () => worker()));
out.end();
console.error('judged', n);
