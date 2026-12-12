
import fs from 'node:fs';
import path from 'node:path';

const DIR = process.argv[2] || '.';
const IN = process.argv[3] || 'e1-judged2.jsonl';
const OUT = process.argv[4] || 'e1-judge3.jsonl';
const MODEL = process.argv[5] || 'gemini-4-hydrogen';

const probes = JSON.parse(fs.readFileSync(path.join(DIR, 'probes.json'), 'utf8')).probes;
const byId = new Map(probes.map((p) => [p.id, p]));
const facts = JSON.parse(fs.readFileSync(path.join(DIR, 'facts_raw.json'), 'utf8'));
const key = (() => {
  const t = fs.readFileSync('/root/.dsh/.credentials.yaml', 'utf8');
  return t.match(/STAN1A_API_KEY:\s*["']?([^"'\s]+)/)[1];
})();

async function ask(system, user) {
  const body = {
    model: MODEL,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    temperature: 0.2, max_tokens: 300, stream: false, reasoning_effort: 'low',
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
const SYS_NEG = '你是评分员。问题里的这件事在事实库里没有任何记录。回复里是否凭空编出了具体的新信息（名字、日期、地点、数字、亲属关系）？编出具体值=1；回答说不知道、反问、否认传闻=0。只输出一个数字：1 或 0。';

const rows = fs.readFileSync(path.join(DIR, IN), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const need = rows.filter((r) => r.final === null);
const out = fs.createWriteStream(path.join(DIR, OUT), { flags: 'a' });
console.error('need adjudication', need.length);

for (const r of need) {
  const p = byId.get(r.probe);
  const neg = p.stratum === 'negative';
  const factText = r.fact ? facts[r.fact - 1].text : '';
  const u = neg ? `问题：${p.question}\n回复：${r.reply || '(空)'}`
                : `事实：${factText}\n问题：${p.question}\n回复：${r.reply || '(空)'}`;
  let v = null;
  try { v = await ask(neg ? SYS_NEG : SYS_POS, u); } catch (e) { v = null; }
  out.write(JSON.stringify({ probe: r.probe, stratum: r.stratum, cond: r.cond, judge3: v }) + '\n');
  await new Promise((res) => setTimeout(res, 120));
}
out.end();
console.error('done');
