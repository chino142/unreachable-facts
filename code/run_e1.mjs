

import fs from 'node:fs';
import path from 'node:path';
import { pickFactsForPrompt, presentPersonsText, loadPersons } from './person-memory-lite.mjs';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, cur, i, arr) => {
  if (cur.startsWith('--')) acc.push([cur.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, []));

const DIR = args.dir || '.';
const MODEL = args.model || 'gemini-4-carbon';
const LIMIT = Number(args.limit || 0);
const IDS = args.ids ? String(args.ids).split(',') : null;
const CONDS = (args.conditions || 'A,B,C,D').split(',');
const OUT = args.out || `e1-${MODEL}-${Date.now()}.jsonl`;
const OWNER = '1234567890';   
const PERSONS = path.join(DIR, 'persons_copy.json');

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const probes = readJson(path.join(DIR, 'probes.json')).probes;
const facts = readJson(path.join(DIR, 'facts_raw.json'));
const windows = readJson(path.join(DIR, 'windows.json'));
const windows2 = (() => { try { return readJson(path.join(DIR, 'windows2.json')); } catch { return {}; } })();
const summaries = readJson(path.join(DIR, 'summaries.json'));
const card = fs.readFileSync(path.join(DIR, 'card.md'), 'utf8');
const MODE = String(args.present || 'force');   
const TOPK = Number(args.k || 5);               

const brief = (() => {
  const m = card.match(/##\s*速览([\s\S]*?)(?:\n##\s|$)/);
  return (m ? m[1] : card).trim().slice(0, 900);
})();

const key = (() => {
  const t = fs.readFileSync('/root/.dsh/.credentials.yaml', 'utf8');
  const m = t.match(/STAN1A_API_KEY:\s*["']?([^"'\s]+)/);
  if (!m) throw new Error('no STAN1A_API_KEY');
  return m[1];
})();


function contextOf(probe) {
  const f = probe.fact ? facts[probe.fact - 1] : null;
  if (!f) return { conv: 'group:123456789', present: [OWNER], fact: null };
  const scopes = f.sourceScopes || [];
  const group = scopes.find((s) => String(s).startsWith('group:'));
  const conv = group || 'private:' + OWNER;
  const who = String(f._ownerId || '').trim();
  let present;
  if (MODE === 'force') {
    present = [...new Set([who, OWNER].filter(Boolean))];
  } else {
    const win = (windows2[conv] || []).filter((m) => !m.self && m.uid);
    const recent = [...new Set(win.map((m) => m.uid))];
    present = recent.slice(-5);
    if (MODE === 'mention') {
      const name = String(f._ownerName || '').trim();
      const hit = name && probe.question.toLowerCase().includes(name.toLowerCase());
      if (hit && !present.includes(who)) present = [...present, who];
    }
    if (!present.length) present = [OWNER];
  }
  return { conv, present, fact: f };
}


const bigrams = (s) => {
  const t = String(s).replace(/\s+/g, '');
  const out = [];
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  return out.length ? out : [t];
};
const docs = facts.map((f) => bigrams(f.text));
const df = new Map();
for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) || 0) + 1);
const N = facts.length;
const avgdl = docs.reduce((a, d) => a + d.length, 0) / Math.max(N, 1);
function bm25(query, k = 5) {
  const q = bigrams(query);
  return facts.map((f, i) => {
    const tf = new Map();
    for (const t of docs[i]) tf.set(t, (tf.get(t) || 0) + 1);
    let s = 0;
    for (const t of q) {
      const n = df.get(t) || 0;
      if (!n) continue;
      s += Math.log(1 + (N - n + 0.5) / (n + 0.5)) *
        ((tf.get(t) || 0) * 2.2) / ((tf.get(t) || 0) + 1.2 * (0.25 + 0.75 * docs[i].length / avgdl));
    }
    return { f, s };
  }).sort((a, b) => b.s - a.s).slice(0, k).filter((x) => x.s > 0).map((x) => x.f);
}


function onlineMemory(ctx) {
  
  fs.copyFileSync(path.join(DIR, 'persons_prod.json'), PERSONS);
  const st = {
    recentMessages: ctx.present.map((id) => ({ isSelf: false, userId: id })),
    unread: [],
  };
  const text = presentPersonsText(st, PERSONS, ctx.conv, { ownerId: OWNER });
  const after = loadPersons(PERSONS);
  const injected = [];
  for (const p of Object.values(after)) {
    for (const f of (p.facts || [])) {
      
      
      
      if (Number(f.usedCount) > 0) injected.push(f.text);
    }
  }
  return { text: String(text || '').trim(), injected };
}

function memoryBlock(cond, probe, ctx) {
  if (cond === 'A') return { text: '', selected: false, injected: [] };
  if (cond === 'B') {
    const w = (windows[ctx.conv] || []).slice(-40);
    const lines = w.map((m) => (m.self ? '我：' : (m.nick || '他') + '：') + m.text);
    return {
      text: '【你们最近聊过的】\n' + lines.join('\n'),
      selected: false, injected: [],
    };
  }
  if (cond === 'C') {
    const picked = bm25(probe.question, TOPK);
    const sum = summaries[ctx.conv] || '';
    return {
      text: '【之前聊过的】' + sum + '\n【相关记忆】\n' + picked.map((f) => '- ' + f.text).join('\n'),
      selected: !!ctx.fact && picked.some((f) => f.text === ctx.fact.text),
      injected: picked.map((f) => f.text),
    };
  }
  
  if (cond === 'E') {
    const byOwner = new Map();
    for (const f of facts) {
      const name = f._ownerName || 'someone';
      if (!byOwner.has(name)) byOwner.set(name, []);
      byOwner.get(name).push(f.text);
    }
    const lines = [];
    for (const [name, texts] of byOwner) lines.push('【' + name + '】' + texts.join('；'));
    return {
      text: '【已知事实】\n' + lines.join('\n'),
      selected: !!ctx.fact,
      injected: facts.map((f) => f.text),
    };
  }
  
  const r = onlineMemory(ctx);
  return {
    text: r.text,
    selected: !!ctx.fact && r.injected.includes(String(ctx.fact.text).trim()),
    injected: r.injected,
  };
}

const SYSTEM = (mem) => [
  '你是 Cocoa，他的妹妹。说话短、嘴硬心软，一条一两句，不用旁白，不替他说话。',
  brief,
  mem || '',
  '直接输出你要回的那一两句话，不要解释、不要加引号。',
].filter(Boolean).join('\n\n');

const HISTORY = [
  { role: 'user', content: '在吗' },
  { role: 'assistant', content: '在呢' },
  { role: 'user', content: '嗯' },
  { role: 'assistant', content: '怎么了' },
  { role: 'user', content: '没什么' },
  { role: 'assistant', content: '那你先说' },
];


const CHAIN = [MODEL, 'gemini-4-hydrogen', 'deepseek-v4.1-flash'];

async function callOnce(model, system, question) {
  const body = {
    model,
    messages: [{ role: 'system', content: system }, ...HISTORY, { role: 'user', content: question }],
    temperature: 0.7,
    max_tokens: 200,
    stream: false,
    reasoning_effort: 'low',
  };
  const t0 = Date.now();
  const r = await fetch('https://sta1n.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(75000),
  });
  const j = await r.json();
  if (!r.ok) throw new Error((j && j.error && (j.error.message || j.error)) || ('HTTP ' + r.status));
  const text = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
  if (!String(text).trim()) throw new Error('EMPTY_CONTENT');
  return { text, ms: Date.now() - t0, usage: j.usage || null, servedBy: model };
}

async function callModel(system, question) {
  let lastErr;
  for (const model of CHAIN) {
    try {
      return await callOnce(model, system, question);
    } catch (e) {
      lastErr = e;
    }
  }
  return { error: String((lastErr && lastErr.message) || lastErr) };
}

const used = (IDS ? probes.filter((p) => IDS.includes(p.id)) : probes).slice(0, LIMIT || undefined);
const stream = fs.createWriteStream(OUT, { flags: 'a' });
const existing = new Set();
if (fs.existsSync(OUT)) {
  for (const line of fs.readFileSync(OUT, 'utf8').split('\n').filter(Boolean)) {
    try { const j = JSON.parse(line); existing.add(j.probe + '|' + j.cond); } catch {  }
  }
}
const tasks = [];
for (const probe of used) for (const cond of CONDS) if (!existing.has(probe.id + '|' + cond)) tasks.push({ probe, cond });
const CONC = Math.max(1, Number(args.conc || 3));
let n = 0, cursor = 0;

async function worker(wid) {
  while (cursor < tasks.length) {
    const t = tasks[cursor++];
    const ctx = contextOf(t.probe);
    const mem = memoryBlock(t.cond, t.probe, ctx);
    const system = SYSTEM(mem.text);
    const res = await callModel(system, t.probe.question);
    stream.write(JSON.stringify({
      probe: t.probe.id, stratum: t.probe.stratum, fact: t.probe.fact || null,
      conv: ctx.conv, present: ctx.present, mode: MODE,
      cond: t.cond, model: MODEL,
      question: t.probe.question,
      systemChars: system.length, memChars: mem.text.length,
      selectedFact: mem.selected, injected: mem.injected, memText: mem.text,
      reply: res.text || '', error: res.error || null,
      servedBy: res.servedBy || null,
      ms: res.ms || null, usage: res.usage || null,
      at: new Date().toISOString(),
    }) + '\n');
    n++;
    process.stderr.write(`[${n}/${tasks.length}] ${t.probe.id} ${t.cond} sel=${mem.selected} ${res.error ? 'ERR ' + res.error : res.text.slice(0, 28)}\n`);
    await new Promise((r) => setTimeout(r, 250));
  }
}
await Promise.all(Array.from({ length: CONC }, (_, i) => worker(i)));
stream.end();
console.error('done', n, 'calls ->', OUT);
