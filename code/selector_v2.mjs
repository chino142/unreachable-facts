














import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const MAX_FACTS_PER_PERSON = 40;
export const FACT_MAX_CHARS = 120;
export const MAX_PEOPLE_IN_PROMPT = 5;

const ACCOUNT_RE = /^\d{5,12}$/;
const LOCK_STALE_MS = 10000;
const LOCK_WAIT_MS = 2000;

let cache = { file: '', version: '', data: {} };

function fileVersion(file) {
  try {
    const st = fs.statSync(file, { bigint: true });
    
    return `${st.ino}:${st.size}:${st.mtimeNs}`;
  } catch {
    return '';
  }
}

export function loadPersons(file) {
  const version = fileVersion(file);
  if (cache.file === file && cache.version === version) return cache.data;
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    cache = { file, version, data: data && typeof data === 'object' ? data : {} };
  } catch (e) {
    if (cache.file === file) {
      
      console.error(`[persons] 读取失败，沿用上次缓存: ${e?.message ?? e}`);
      return cache.data;
    }
    cache = { file, version: '', data: {} };
  }
  return cache.data;
}


function sleepSync(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) {  }
  }
}


function withLock(file, fn) {
  const lockPath = `${file}.lock`;
  const deadline = Date.now() + LOCK_WAIT_MS;
  let fd = null;
  for (;;) {
    try {
      fd = fs.openSync(lockPath, 'wx');
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      
      try {
        const st = fs.statSync(lockPath);
        if (Date.now() - st.mtimeMs > LOCK_STALE_MS) { fs.unlinkSync(lockPath); continue; }
      } catch { continue; }
      if (Date.now() > deadline) throw new Error('人物档案正被其它进程写入，稍后再试');
      sleepSync(40);
    }
  }
  try {
    return fn();
  } finally {
    try { fs.closeSync(fd); } catch {}
    try { fs.unlinkSync(lockPath); } catch {}
  }
}

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch {}
    throw e;
  }
  cache = { file, version: fileVersion(file), data };
}

export function savePersons(file, data) {
  writeAtomic(file, data);
}


function normFact(s) {
  return String(s || '').replace(/[\s，。；、,.!?！？：:;"'“”‘’()（）【】\[\]]/g, '');
}

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = new Array(n + 1);
  let cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}






function diceCoefficient(a, b) {
  if (!a.length || !b.length) return 0;
  const counts = new Map();
  for (const ch of a) counts.set(ch, (counts.get(ch) || 0) + 1);
  let inter = 0;
  for (const ch of b) {
    const n = counts.get(ch) || 0;
    if (n > 0) { inter += 1; counts.set(ch, n - 1); }
  }
  return (2 * inter) / (a.length + b.length);
}











export function similarFact(a, b) {
  const x = normFact(a);
  const y = normFact(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (Math.min(x.length, y.length) < 12) return false;

  const hasNegation = (s) => /[不没未别无]/.test(s);
  if (hasNegation(x) !== hasNegation(y)) return false;

  const maxLen = Math.max(x.length, y.length);
  
  if (levenshtein(x, y) <= Math.max(1, Math.floor(maxLen * 0.08))) return true;
  
  
  
  
  
  
  
  
  
  
  
  
  const dice = diceCoefficient(x, y);
  if (dice < 0.55) return false;
  const normDist = levenshtein(x, y) / maxLen;
  return normDist <= 0.6;
}

function validId(id) {
  return ACCOUNT_RE.test(String(id || '').trim());
}




export const CLARITY_ORDER = ['vivid', 'clear', 'fuzzy', 'trace'];





export const KIND_ORDER = ['identity', 'habit', 'preference', 'event'];
const LEVEL = { vivid: 0, clear: 1, fuzzy: 2, trace: 3 };

const EMOTION_STRONG_RE = /喜欢|想念|想你|舍不得|难过|委屈|哭|心疼|感动|害怕|孤单|抱歉|对不起|谢谢|抱抱|亲亲|陪伴|永远|最爱|在乎|重要/g;
const EMOTION_MEDIUM_RE = /开心|高兴|笑死|可爱|温柔|生气|烦|郁闷|害羞|讨厌|夸|凶|累|困|饿|紧张|激动/g;
const FIRST_RE = /第一次|初次|头一次|最早|最开始|刚认识|认识你|纪念日|第一天/;
const PROMISE_RE = /答应|约定|说好|以后|下次|记得|不要忘|别忘了|保证|发誓/;

const IDENTITY_RE = /(群主|管理员|老板|程序员|工程师|学生|老师|医生|律师|设计师|运营|保洁|司机|店长|工作|职业|专业|大学|毕业|公司|工作室|开店|创业|养了|住在|来自|软件|程序)/;
const CONFLICT_RE = /吵架|道歉|对不起|和好|误会|冷战|原谅|凶你/;
const SELF_RE = /我(?:喜欢|讨厌|想要|是|会|在|叫)|我的/;

export const MEMORY_CFG_DEFAULTS = {
  enabled: true,
  
  maxPromptChars: 700,
  recentDays: 7,        
  fuzzyAfterDays: 7,    
  forgetAfterDays: 60,  
  minOwnerImportance: 65,
  dailyHour: 4,
};

export function memoryCfg(overrides = {}) {
  const o = overrides || {};
  const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Number(v))) : d);
  return {
    enabled: o.enabled !== false,
    maxPromptChars: num(o.maxPromptChars, MEMORY_CFG_DEFAULTS.maxPromptChars, 120, 4000),
    recentDays: num(o.recentDays, MEMORY_CFG_DEFAULTS.recentDays, 1, 90),
    fuzzyAfterDays: num(o.fuzzyAfterDays, MEMORY_CFG_DEFAULTS.fuzzyAfterDays, 1, 90),
    forgetAfterDays: num(o.forgetAfterDays, MEMORY_CFG_DEFAULTS.forgetAfterDays, 7, 3650),
    minOwnerImportance: num(o.minOwnerImportance, MEMORY_CFG_DEFAULTS.minOwnerImportance, 1, 100),
    dailyHour: num(o.dailyHour, MEMORY_CFG_DEFAULTS.dailyHour, 0, 23),
  };
}


export function emotionScore(text) {
  const t = String(text || '');
  
  
  const count = (re) => {
    let n = 0;
    for (const m of t.matchAll(re)) {
      const prev = t.slice(Math.max(0, m.index - 1), m.index);
      if (/[不没未别无]/.test(prev)) continue;
      n += 1;
    }
    return n;
  };
  const strong = count(EMOTION_STRONG_RE);
  const medium = count(EMOTION_MEDIUM_RE);
  return Math.min(24, strong * 8 + medium * 3);
}





export function scoreFactImportance(text, { sourceScopes = [], ownerId = '', direct = false } = {}) {
  const t = String(text || '');
  let importance = 8;
  const reasons = ['基础'];
  const scopes = Array.isArray(sourceScopes) ? sourceScopes.map(String) : [];

  const isOwnerPrivate = Boolean(ownerId) && scopes.includes('private:' + ownerId);
  
  
  const inGroupContext = scopes.some((x) => x.startsWith('group:')) || scopes.includes('group-public') || scopes.includes('global');
  const isOwnerGroup = Boolean(ownerId) && inGroupContext && t.includes('哥哥');
  if (isOwnerPrivate) { importance += 42; reasons.push('主人的私聊'); }
  else if (isOwnerGroup) { importance += 32; reasons.push('和主人有关'); }
  if (direct) { importance += 8; reasons.push('直接对她说'); }

  const emo = emotionScore(t);
  if (emo) { importance += emo; reasons.push('情绪浓度 ' + emo); }
  if (FIRST_RE.test(t)) { importance += 30; reasons.push('第一次 / 最早'); }
  if (PROMISE_RE.test(t)) { importance += 16; reasons.push('约定 / 承诺'); }
  if (CONFLICT_RE.test(t)) { importance += 14; reasons.push('矛盾 / 道歉'); }
  
  
  
  if (IDENTITY_RE.test(t)) { importance += 10; reasons.push('身份信息'); }
  if (SELF_RE.test(t)) { importance += 5; reasons.push('关于自己'); }
  if (t.length < 6) { importance -= 12; reasons.push('太短'); }

  return { importance: Math.max(1, Math.min(100, Math.round(importance))), reasons };
}


export function normalizeFact(fact, ownerId = '') {
  const f = { ...fact };
  if (!Number.isFinite(Number(f.importance))) {
    f.importance = scoreFactImportance(String(f.text || ''), { sourceScopes: f.sourceScopes, ownerId }).importance;
  }
  if (!CLARITY_ORDER.includes(f.clarity)) f.clarity = 'clear';
  if (!Number.isFinite(Number(f.at))) f.at = Date.now();
  if (!Number.isFinite(Number(f.lastSeenAt))) f.lastSeenAt = f.at;
  if (!Number.isFinite(Number(f.recallCount))) f.recallCount = 0;
  
  
  if (!KIND_ORDER.includes(f.kind)) f.kind = 'event';
  if (!Number.isFinite(Number(f.usedCount))) f.usedCount = 0;
  return f;
}

function ownerProtected(fact, cfg, ownerId) {
  if (fact.pinned) return true;
  
  
  if (fact.core) return true;
  if (fact.anchor) return true;
  if (fact.importance >= cfg.minOwnerImportance) return true;
  const scopes = Array.isArray(fact.sourceScopes) ? fact.sourceScopes : [];
  return Boolean(ownerId) && scopes.includes('private:' + ownerId);
}






export function isCoreFact(fact) {
  return Boolean(fact && fact.core);
}










export function isAnchorFact(fact) {
  return Boolean(fact && fact.anchor);
}


function neverDecays(fact) {
  return Boolean(fact && (fact.core || fact.anchor || fact.pinned));
}


export function targetClarity(fact, cfg = {}, now = Date.now(), ownerId = '') {
  const c = memoryCfg(cfg);
  const f = normalizeFact(fact, ownerId);
  
  if (neverDecays(f)) return 'vivid';
  
  
  if (f.kind === 'identity') return 'vivid';
  const DAY = 86400000;
  
  
  const sinceSeenDays = Math.max(0, (now - f.lastSeenAt) / DAY);

  
  
  
  
  
  
  
  const usedCount = Number(f.usedCount) || 0;

  
  if (sinceSeenDays > c.forgetAfterDays && f.importance < 50 && usedCount < 2
    && !ownerProtected(f, c, ownerId)) return 'forgotten';

  const importanceNorm = Math.min(1, f.importance / 100);
  const recencyNorm = Math.max(0, 1 - sinceSeenDays / c.forgetAfterDays);
  const usageNorm = Math.min(1, usedCount / 10);
  const emotionNorm = Math.min(1, emotionScore(f.text) / 24);

  let retention = 0.40 * importanceNorm
    + 0.30 * recencyNorm
    + 0.15 * usageNorm
    + 0.15 * emotionNorm;

  
  if (f.kind === 'habit' || f.kind === 'preference') retention += 0.08;

  
  if (sinceSeenDays <= c.recentDays) retention = Math.max(retention, 0.50);
  else {
    const buffer = Math.max(1, c.recentDays);
    const over = sinceSeenDays - c.recentDays;
    if (over <= buffer) retention = Math.max(retention, 0.50 * (1 - over / buffer));
  }

  if (retention >= 0.70) return 'vivid';
  if (retention >= 0.45) return 'clear';
  if (retention >= 0.25) return 'fuzzy';
  if (retention >= 0.12) return 'trace';
  
  if (sinceSeenDays <= c.forgetAfterDays) return 'trace';
  return 'forgotten';
}


function bigramsOf(s) {
  const t = String(s || '').replace(/\s+/g, '');
  const out = [];
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  return out;
}


function relevanceOf(text, incoming) {
  if (!incoming) return 0;
  const q = new Set(bigramsOf(incoming));
  if (!q.size) return 0;
  const b = bigramsOf(text);
  if (!b.length) return 0;
  let hit = 0;
  for (const g of b) if (q.has(g)) hit += 1;
  return hit / b.length;
}


export function pickFactsForPrompt(facts, convKey, maxChars, now = Date.now(), ownerId = '', options = {}) {
  const budget = Math.max(120, Number(maxChars) || MEMORY_CFG_DEFAULTS.maxPromptChars);
  
  
  
  
  const maxFacts = Math.max(1, Math.min(10, Number(options.maxFacts) || 6));
  const incoming = String((options && options.incoming) || '');
  const key = String(convKey || '');
  const isPrivate = key.startsWith('private:');
  
  
  
  const owner = String(ownerId || '').trim();
  const ownerPrivate = isPrivate && Boolean(owner) && key === 'private:' + owner;
  const eligible = (Array.isArray(facts) ? facts : [])
    .map((f) => normalizeFact(f, ownerId))
    .filter((f) => {
      
      
      
      if (f?.visibility === 'private' && !ownerPrivate) return false;
      
      
      if (f?.core) return true;
      if (Array.isArray(f?.sourceScopes) && f.sourceScopes.length) {
        
        if (f.sourceScopes.includes('global')) return true;
        
        if (key && f.sourceScopes.includes(key)) return true;
        
        
        
        if (!key && f.sourceScopes.includes('group-public')) return true;
        
        
        
        if (ownerPrivate && (f.sourceScopes.includes('group-public') || f.sourceScopes.some((x) => String(x).startsWith('group:')))) return true;
        return false;
      }
      
      
      
      return f?.visibility === 'group-public';
    })
    .filter((f) => f.pinned || f.core || f.anchor || f.clarity !== 'trace')
    .sort((a, b) => {
      
      
      if (Boolean(b.core) !== Boolean(a.core)) return b.core ? 1 : -1;
      
      
      if (Boolean(b.anchor) !== Boolean(a.anchor)) return b.anchor ? 1 : -1;
      if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
      if (b.importance !== a.importance) return b.importance - a.importance;
      
      
      const ra = relevanceOf(a.text, incoming);
      const rb = relevanceOf(b.text, incoming);
      if (Math.abs(rb - ra) > 1e-9) return rb - ra;
      return b.at - a.at;
    });

  const out = [];
  let used = 0;
  
  
  
  const maxAnchors = Math.max(0, Math.min(30, Number(options.maxAnchors) || 6));
  const maxCore = Math.max(0, Math.min(20, Number(options.maxCore) || 8));
  let nCore = 0;
  let nAnchor = 0;
  let nPlain = 0;
  for (const f of eligible) {
    const text = String(f.text || '').trim();
    if (!text) continue;
    
    if (f.core) { if (nCore >= maxCore) continue; nCore += 1; }
    else if (f.anchor) { if (nAnchor >= maxAnchors) continue; nAnchor += 1; }
    else { if (nPlain >= maxFacts) continue; nPlain += 1; }
    if (used + text.length > budget && out.length) break;
    out.push(text);
    used += text.length + 1;
  }
  return out;
}






export function applyDailyDecay(file, { cfg = {}, ownerId = '', now = Date.now(), force = false, steps = 1, preDeleteForgotten = null } = {}) {
  const c = memoryCfg(cfg);
  if (!c.enabled) return { ok: true, changed: false, skipped: 'disabled' };
  
  const guard = file + '.decay.json';
  
  
  const today = new Date(now + 8 * 3600e3).toISOString().slice(0, 10);
  if (!force) {
    try {
      const g = JSON.parse(fs.readFileSync(guard, 'utf8'));
      if (g?.lastDate === today) return { ok: true, changed: false, skipped: 'already-today' };
    } catch {  }
  }
  const result = { ok: true, changed: false, stepped: 0, restored: 0, forgotten: 0, forgottenFacts: [] };
  return withLock(file, () => {
    const data = JSON.parse(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '{}');
    
    
    
    
    
    const doomed = [];
    for (const id of Object.keys(data)) {
      for (const raw of data[id].facts || []) {
        const nf = normalizeFact(raw, ownerId);
        if (nf.clarity !== 'trace') continue;
        if (targetClarity(nf, c, now, ownerId) !== 'forgotten') continue;
        doomed.push({
          pid: id,
          name: data[id].name || '',
          alias: Array.isArray(data[id].alias) ? data[id].alias.slice() : [],
          text: String(nf.text || ''),
          sourceScopes: Array.isArray(nf.sourceScopes) ? nf.sourceScopes.slice() : [],
        });
      }
    }
    let allowDelete = true;
    if (doomed.length && typeof preDeleteForgotten === 'function') {
      try {
        preDeleteForgotten(doomed);
      } catch (e) {
        allowDelete = false;
        result.archiveError = String(e?.message ?? e);
      }
    }
    const passes = Math.max(1, Math.min(30, Math.round(Number(steps)) || 1));
    for (let pass = 0; pass < passes; pass += 1) {
      let passChanged = false;
      for (const id of Object.keys(data)) {
        const person = data[id];
        const keep = [];
        for (const raw of person.facts || []) {
          const f = normalizeFact(raw, ownerId);
          const target = targetClarity(f, c, now, ownerId);
          const cur = LEVEL[f.clarity] ?? 1;
          
          
          
          const tgt = target === 'forgotten' ? CLARITY_ORDER.length : (LEVEL[target] ?? 1);
          if (tgt > cur) {
            const next = CLARITY_ORDER[cur + 1];
            if (!next) {
              if (!allowDelete) {
                
                result.forgottenDeferred = (result.forgottenDeferred || 0) + 1;
                keep.push(f);
                continue;
              }
              result.forgotten += 1;
              
              
              if (result.forgottenFacts.length < 200) {
                result.forgottenFacts.push({
                  pid: id,
                  name: person.name || '',
                  alias: Array.isArray(person.alias) ? person.alias.slice() : [],
                  text: String(f.text || ''),
                  sourceScopes: Array.isArray(f.sourceScopes) ? f.sourceScopes.slice() : [],
                });
              }
              passChanged = true;
              continue;
            }
            f.clarity = next;
            result.stepped += 1;
            passChanged = true;
          } else if (tgt < cur) {
            f.clarity = CLARITY_ORDER[cur - 1];
            
            
            
            
            
            
            
            result.restored += 1;
            passChanged = true;
          }
          keep.push(f);
        }
        person.facts = keep;
        
        
        if (!keep.length) data[id] = { ...person, facts: [] };
      }
      result.changed = result.changed || passChanged;
      if (!passChanged) break;
    }
    if (result.changed) writeAtomic(file, data);
    try { fs.writeFileSync(guard, JSON.stringify({ lastDate: today, at: now }), 'utf8'); } catch {  }
    return result;
  });
}


export function memoryStatus(file, { ownerId = '', now = Date.now(), cfg = {} } = {}) {
  const c = memoryCfg(cfg);
  const data = loadPersons(file);
  const dist = { vivid: 0, clear: 0, fuzzy: 0, trace: 0, forgotten: 0 };
  let facts = 0;
  let pinned = 0;
  let chars = 0;
  for (const p of Object.values(data)) {
    for (const raw of p.facts || []) {
      const f = normalizeFact(raw, ownerId);
      facts += 1;
      chars += String(f.text || '').length;
      if (f.pinned) pinned += 1;
      dist[targetClarity(f, c, now, ownerId)] = (dist[targetClarity(f, c, now, ownerId)] || 0) + 1;
    }
  }
  return { people: Object.keys(data).length, facts, pinned, chars, avgChars: facts ? Math.round(chars / facts) : 0, clarity: dist };
}


export function addFact(file, pid, name, text, extra = {}) {
  const id = String(pid || '').trim();
  const t = String(text || '').trim().slice(0, FACT_MAX_CHARS);
  if (!validId(id)) return { ok: false, error: '账号 ID 格式无效' };
  if (!t) return { ok: false, error: 'text 不能为空' };

  return withLock(file, () => {
    
    const data = JSON.parse(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '{}');
    const person = data[id] || { name: '', alias: [], facts: [] };
    if (name) person.name = String(name).trim().slice(0, 40);
    person.facts = Array.isArray(person.facts) ? person.facts : [];
    const dup = person.facts.find((f) => similarFact(String(f?.text || '').trim(), t));
    if (dup) {
      
      
      dup.lastSeenAt = Date.now();
      dup.recallCount = (Number(dup.recallCount) || 0) + 1;
      const idx = CLARITY_ORDER.indexOf(dup.clarity);
      if (idx > 0) dup.clarity = CLARITY_ORDER[idx - 1];
      person.updatedAt = Date.now();
      data[id] = person;
      writeAtomic(file, data);
      return { ok: true, created: false, revived: true };
    }
    const fact = { text: t, at: Date.now() };
    
    
    
    
    
    
    
    const hadScope = Array.isArray(extra.sourceScopes) && extra.sourceScopes.length;
    if (!hadScope) {
      return {
        ok: false,
        error: 'addFact 必须显式指定 sourceScopes（如 ["group:123456789"] / ["private:1234567890"] / ["global"]）。'
          + '缺省会默认全局可见，等于把这条事实泄露到所有会话，所以直接拒绝。',
      };
    }
    fact.sourceScopes = extra.sourceScopes;
    fact.visibility = extra.visibility || 'group-public';
    
    
    const scored = scoreFactImportance(t, {
      sourceScopes: fact.sourceScopes,
      ownerId: extra.ownerId,
      direct: extra.direct,
    });
    fact.importance = scored.importance;
    fact.clarity = 'vivid';
    fact.lastSeenAt = fact.at;
    fact.recallCount = 0;
    if (extra.pinned) fact.pinned = true;
    if (extra.core) fact.core = true;
    
    if (extra.anchor) {
      fact.anchor = true;
      
      if (!Array.isArray(fact.sourceScopes) || !fact.sourceScopes.length) {
        return { ok: false, error: 'anchor 事实必须带 sourceScopes（否则无法做群隔离）' };
      }
    }
    
    if (KIND_ORDER.includes(extra.kind)) fact.kind = extra.kind;
    if (extra.reviewed) fact.reviewed = true;
    if (extra.evidence) fact.evidence = String(extra.evidence).slice(0, 200);
    person.facts.push(fact);
    if (person.facts.length > MAX_FACTS_PER_PERSON) {
      
      
      person.facts = person.facts
        .map((f) => normalizeFact(f, extra.ownerId))
        .sort((a, b) => {
          
          if (Boolean(b.core) !== Boolean(a.core)) return b.core ? 1 : -1;
          
          if (Boolean(b.anchor) !== Boolean(a.anchor)) return b.anchor ? 1 : -1;
          if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
          if ((b.importance || 0) !== (a.importance || 0)) return (b.importance || 0) - (a.importance || 0);
          return (b.at || 0) - (a.at || 0);
        })
        .slice(0, MAX_FACTS_PER_PERSON);
    }
    person.updatedAt = Date.now();
    data[id] = person;
    writeAtomic(file, data);
    return { ok: true, created: true };
  });
}

export function removeFact(file, pid, text) {
  const id = String(pid || '').trim();
  if (!validId(id)) return { ok: false, error: '账号 ID 格式无效' };
  const target = normFact(text);
  return withLock(file, () => {
    const data = JSON.parse(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '{}');
    const person = data[id];
    if (!person) return { ok: false, error: '没有这个人' };
    const before = (person.facts || []).length;
    person.facts = (person.facts || []).filter((f) => {
      const t = String(f?.text || '').trim();
      return t !== String(text || '').trim() && normFact(t) !== target;
    });
    if (!person.facts.length) delete data[id];
    else data[id] = person;
    writeAtomic(file, data);
    return { ok: true, removed: before - person.facts.length };
  });
}









export function updateFact(file, pid, oldText, newText, { scope = '', kind = '' } = {}) {
  const id = String(pid || '').trim();
  if (!validId(id)) return { ok: false, reason: 'bad-id' };
  const oldTrim = String(oldText || '').trim();
  const newTrim = String(newText || '').replace(/\s+/g, ' ').trim();
  if (!oldTrim || !newTrim) return { ok: false, reason: 'empty' };
  if (newTrim.length > FACT_MAX_CHARS) return { ok: false, reason: 'too-long' };
  if (oldTrim === newTrim || normFact(oldTrim) === normFact(newTrim)) return { ok: false, reason: 'unchanged' };

  return withLock(file, () => {
    const data = JSON.parse(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '{}');
    const person = data[id];
    if (!person || !Array.isArray(person.facts)) return { ok: false, reason: 'not-found' };
    const idx = person.facts.findIndex((f) => String(f?.text || '').trim() === oldTrim);
    if (idx < 0) return { ok: false, reason: 'old-not-found' };

    const target = person.facts[idx];
    if (target.core || target.anchor || target.pinned) {
      return { ok: false, reason: 'protected' };
    }
    if (scope) {
      const scopes = Array.isArray(target.sourceScopes) ? target.sourceScopes.map(String) : [];
      if (!scopes.includes(String(scope))) {
        return { ok: false, reason: 'scope-mismatch' };
      }
    }

    const now = Date.now();
    target.text = newTrim;
    target.at = now;
    target.lastSeenAt = now;
    target.clarity = 'vivid';
    if (kind && KIND_ORDER.includes(kind)) target.kind = kind;
    writeAtomic(file, data);
    return { ok: true, updated: true, oldText: oldTrim, newText: newTrim };
  });
}














const INJECT_LOG_MAX = 2 * 1024 * 1024;
function recordInjections(file, convKey, texts) {
  if (!Array.isArray(texts) || !texts.length) return;
  try {
    const out = `${file}.injections.jsonl`;
    try {
      if (fs.statSync(out).size > INJECT_LOG_MAX) fs.renameSync(out, `${out}.1`);
    } catch {  }
    
    
    try {
      const size = fs.statSync(out).size;
      if (size > 0) {
        const len = Math.min(16384, size);
        const buf = Buffer.alloc(len);
        const fd = fs.openSync(out, 'r');
        fs.readSync(fd, buf, 0, len, size - len);
        fs.closeSync(fd);
        const lastLine = buf.toString('utf8').split('\n').filter(Boolean).pop();
        if (lastLine) {
          const prev = JSON.parse(lastLine);
          if (prev && prev.c === String(convKey || '') && Date.now() - Number(prev.t) < 5000
            && JSON.stringify(prev.f) === JSON.stringify(texts)) return;
        }
      }
    } catch {  }
    fs.appendFileSync(out, JSON.stringify({ t: Date.now(), c: String(convKey || ''), f: texts }) + '\n', 'utf8');
  } catch {  }

  
  
  
  
  try {
    const data = loadPersons(file);
    const want = new Set(texts.map((x) => String(x)));
    let changed = false;
    for (const p of Object.values(data)) {
      for (const f of (p.facts ?? [])) {
        if (!want.has(String(f.text))) continue;
        f.usedCount = (Number(f.usedCount) || 0) + 1;
        f.lastUsedAt = Date.now();
        changed = true;
      }
    }
    if (changed) savePersons(file, data);
  } catch {  }
}

export function presentPersonsText(st, file, convKey = '', options = {}) {
  if (!file || !st) return '';
  
  const totalBudget = memoryCfg(options.cfg || {}).maxPromptChars;
  let budgetLeft = totalBudget;
  const cfgOwnerId = String(options.ownerId || '');
  const data = loadPersons(file);
  const ids = [];

  const remember = (id) => {
    const i = ids.indexOf(id);
    if (i >= 0) ids.splice(i, 1);
    ids.push(id);
  };
  const scan = (arr, limit) => {
    const list = Array.isArray(arr) ? arr.slice(-limit) : [];
    for (const m of list) {
      if (!m || m.isSelf) continue;
      const id = String(m.userId || '').trim();
      if (id) remember(id);
    }
  };
  scan(st.recentMessages, 40);
  scan(st.unread, 20);

  
  
  
  const incomingMsg = (Array.isArray(st.unread) && st.unread.length) ? st.unread[st.unread.length - 1] : null;
  const incomingText = incomingMsg && !incomingMsg.isSelf ? String(incomingMsg.text || '') : '';
  if (incomingText) {
    for (const [pid, person] of Object.entries(data)) {
      const names = [person && person.name, ...(person && Array.isArray(person.alias) ? person.alias : [])]
        .map((x) => String(x || '').trim())
        .filter((x) => x.length >= 2);
      if (names.some((n) => incomingText.includes(n))) remember(pid);
    }
  }

  
  
  
  
  
  
  
  
  const coreOnly = new Set();
  for (const [pid, p] of Object.entries(data)) {
    if (!Array.isArray(p?.facts)) continue;
    if (!p.facts.some((f) => f && f.core)) continue;
    if (!ids.includes(pid)) coreOnly.add(pid);
    
    
    
    remember(pid);
  }
  if (!ids.length) return '';

  const lines = [];
  const people = ids.slice(-MAX_PEOPLE_IN_PROMPT)
    .map((id) => ({ id, p: data[id], coreOnly: coreOnly.has(id) }))
    .filter((x) => x.p && Array.isArray(x.p.facts) && x.p.facts.length);
  if (!people.length) return '';

  
  
  
  
  
  const LINE_OVERHEAD = 40;
  const baseShare = Math.max(90, Math.floor(totalBudget / people.length) - LINE_OVERHEAD);
  const picked = new Map();
  let used = 0;
  for (const { id, p, coreOnly } of people) {
    
    const pool = coreOnly ? p.facts.filter((f) => f && f.core) : p.facts;
    const facts = pickFactsForPrompt(pool, convKey, Math.min(baseShare, totalBudget - used), Date.now(), cfgOwnerId, { incoming: incomingText });
    if (!facts.length) continue;
    picked.set(id, facts);
    used += facts.reduce((a, s) => a + s.length + 1, 0);
  }
  
  
  for (const { id, p, coreOnly } of people) {
    const left = totalBudget - used;
    if (left <= 40) break;
    if (coreOnly) continue;   
    const cur = picked.get(id) || [];
    const all = pickFactsForPrompt(p.facts, convKey, Math.min(baseShare + left, totalBudget - used), Date.now(), cfgOwnerId, { incoming: incomingText });
    const extra = all.filter((x) => !cur.includes(x));
    if (!extra.length) continue;
    picked.set(id, [...cur, ...extra]);
    used += extra.reduce((a, s) => a + s.length + 1, 0);
  }

  
  
  
  
  for (const { id, p } of people) {
    if ((picked.get(id) || []).length) continue;
    const top = pickFactsForPrompt(p.facts, convKey, totalBudget, Date.now(), cfgOwnerId, { incoming: incomingText }).slice(0, 1);
    if (!top.length) continue;
    let donor = null;
    for (const it of people) {
      if (it.id === id) continue;
      const arr = picked.get(it.id) || [];
      if (arr.length < 2) continue;
      if (!donor || arr.length > (picked.get(donor.id) || []).length) donor = it;
    }
    if (!donor) continue;
    const darr = picked.get(donor.id);
    const removed = darr[darr.length - 1];
    darr.pop();
    picked.set(id, top);
    used += top[0].length - removed.length;
  }

  const isOwnerPrivate = Boolean(cfgOwnerId) && String(convKey) === 'private:' + cfgOwnerId;
  for (const { id, p } of people) {
    const facts = picked.get(id);
    if (!facts || !facts.length) continue; 
    const alias = Array.isArray(p.alias) && p.alias.length ? `（也叫 ${p.alias.join('/')}）` : '';
    
    
    const cleanedFacts = isOwnerPrivate && id === cfgOwnerId
      ? facts
          .map((x) => String(x).trim().replace(/[。；;.\s]+$/, ''))
          .filter((x) => x && !/专属\s*AI|群里那个机器人/.test(x))
          .map((x) => x.replace(/（管理员\s*ownerId）/gi, '').replace(/她/g, '我').trim())
          .filter(Boolean)
      : facts.map((x) => String(x).trim().replace(/[。；;.\s]+$/, '')).filter(Boolean);
    const joined = cleanedFacts.join('；');
    if (!joined) continue;
    const line = isOwnerPrivate && id === cfgOwnerId
      ? `- ${joined}`
      : `- ${p.name || id}${alias}（ID ${id}）：${joined}`;
    if (line.length > budgetLeft && lines.length) break;   
    budgetLeft -= line.length;
    lines.push(line);
  }
  if (!lines.length) return '';
  
  
  const injected = [];
  for (const facts of picked.values()) injected.push(...facts);
  recordInjections(file, convKey, injected);
  const header = isOwnerPrivate && lines.length === 1 && lines[0].startsWith('- ') && !lines[0].includes('（ID ')
    ? '【我记得关于哥哥的事】'
    : '【你记得的这些人】';
  return `${header}\n${lines.join('\n')}\n\n`;
}
