// Build planner: spreads the skill levels you ask for over 6 cards, keeping the cards you own where it can.
import { SHARED_SLOTS, LOADOUTS, LOADOUT_SLOTS, transmuteCost } from './rules.js';
import { hypergeomAllPresent, EXP_FRAC, cardMeetProb, cardMeets, expectedRolls, freshProb } from './card.js';
import { poolFor } from './classdata.js';
import { cardAt, cardLevels, ringLevels, baseSlot, baseLevel } from './score.js';

const S1_SETS = ['vigor', 'magic']; // these sets have no Scales card
const REPLACE_PENALTY = 20; // crystals' worth of reluctance to throw away a card you own
const SOLVE_MS = 500;
const TOTAL_MS = 3500;

export const keysFor = loadouts => [...SHARED_SLOTS, ...loadouts.flatMap(l => LOADOUT_SLOTS.map(s => `${l}.${s}`))];

export function targetsFor({ cls, character, presets }, loadout) {
  const ring = ringLevels(character);
  const out = [];
  cls.skills.forEach(({ id, type }, order) => {
    const cfg = presets[loadout]?.skills?.[id];
    if (!cfg || !cfg.tier || cfg.tier === 'none') return;
    if (type === 'active' && cfg.target == null) return;
    const base = baseLevel(character, id, cls);
    const have = base + (ring[id] ?? 0);
    const need = cfg.target == null ? 1 : Math.max(0, cfg.target - have);
    out.push({ skill: id, type, loadout, tier: cfg.tier, target: cfg.target ?? null, base, ring: ring[id] ?? 0, need, order });
  });
  return out;
}

function wantedSet(ctx, key) {
  const { presets } = ctx;
  const first = LOADOUTS.map(l => presets[l]).find(Boolean);
  const set = (key.includes('.') ? presets[key.split('.')[0]]?.sets.four : first?.sets.two) || null;
  return baseSlot(key) === 'scales' && S1_SETS.includes(set) ? null : set;
}

function acquire(ctx, key, req) {
  const { rules, cls } = ctx;
  const slot = baseSlot(key);
  const pool = poolFor(cls, slot);
  const k = req.length;
  const t = rules.temple;
  const rate = t.uniquePerClaim * (t.slotWeight[slot] ?? 0) / (wantedSet(ctx, key) ? t.setCount : 1);
  const qDrop = hypergeomAllPresent(pool.length, 4, k);
  const drop = rate > 0 && qDrop > 0 ? { kind: 'drop', q: qDrop, claims: 1 / (rate * qDrop), crystal: 0, kinah: 0 } : null;
  let trans = null;
  for (let f = 1; f <= Math.max(k, 1); f++) {
    const q = hypergeomAllPresent(pool.length - f, 4 - f, Math.max(0, k - f));
    if (q <= 0) continue;
    const c = transmuteCost(rules, f);
    const o = { kind: 'transmute', filters: f, fixed: req.slice(0, f), attempts: 1 / q, crystal: c.crystal / q, kinah: c.kinah / q, claims: 0 };
    if (!trans || o.crystal < trans.crystal) trans = o;
  }
  const pick = drop && (drop.claims <= rules.claimLimit || !trans) ? drop : trans;
  return pick && { ...pick, alt: pick === drop ? trans : drop };
}

const scoreOf = (rules, c) => c.crystal + rules.claimWeight * c.claims + c.kinah * 1e-9;

function freshCard(ctx, key, r, req) {
  const { rules } = ctx;
  const p = freshProb(r, rules);
  if (p <= 0) return null;
  const rolls = (1 - p) / p;
  if (rolls > rules.maxRolls) return null;
  const acq = acquire(ctx, key, req);
  if (!acq) return null;
  const cost = {
    crystal: acq.crystal + rolls * rules.redist.crystal,
    kinah: acq.kinah + rules.enhanceKinah.unique + rolls * rules.redist.kinah,
    claims: acq.claims,
  };
  return { acq, p, rolls, enhance: true, cost };
}

// Cheapest way to have a card in this slot with at least the levels in r.
function option(ctx, key, r) {
  const { rules, cls, character } = ctx;
  const req = Object.keys(r).sort((a, b) => r[b] - r[a] || a.localeCompare(b));
  const id = `${key}|${req.map(s => s + r[s]).join()}`;
  if (ctx.memo.has(id)) return ctx.memo.get(id);
  let out = null;
  const take = o => { if (o && (!out || o.score < out.score)) out = o; };
  const slot = baseSlot(key);
  const set = wantedSet(ctx, key);
  const cur = cardAt(character, key);
  const make = (action, x, extra = 0) => ({ key, slot, set, r: { ...r }, req, action, ...x, score: scoreOf(rules, x.cost) + extra });
  const free = { crystal: 0, kinah: 0, claims: 0 };
  const usable = cur && cur.effects.length && (!set || cur.set === set);
  if (usable && cardMeets(cur, r)) {
    take(make('keep', { cost: free, rolls: 0, p: 1 }));
  } else {
    if (req.length <= 4 && req.every(s => poolFor(cls, slot).includes(s))) {
      const f = freshCard(ctx, key, r, req);
      if (f) take(make(cur ? 'replace' : 'get', f, cur ? REPLACE_PENALTY : 0));
      const g = usable && rules.grades[cur.grade];
      if (g && req.every(s => cur.effects.some(e => e.skill === s))) {
        const done = cur.plus >= g.maxPlus;
        const p0 = done ? 0 : cardMeetProb(cur, r, rules);
        const kinah = done ? 0 : rules.enhanceKinah[cur.grade] * (1 - EXP_FRAC[Math.max(0, cur.plus)]);
        if (cur.grade === 'unique') {
          const fresh = freshProb(r, rules);
          const rolls = expectedRolls(p0, fresh);
          if (rolls <= rules.maxRolls) {
            take(make(done ? 'redistribute' : 'enhance', { p0, p: fresh, rolls, cost: { crystal: rolls * rules.redist.crystal, kinah: kinah + rolls * rules.redist.kinah, claims: 0 } }));
          }
        } else if (p0 >= 0.3) {
          const miss = f ? (1 - p0) * (scoreOf(rules, f.cost) + REPLACE_PENALTY) : (1 - p0) * 200;
          take(make('enhance', { p0, p: 0, rolls: 0, risky: p0 < 1, cost: { crystal: 0, kinah, claims: 0 } }, miss));
        }
      }
    }
  }
  ctx.memo.set(id, out);
  return out;
}

// Lines that must be on a card: Chalice pins and the ones picked by hand. { skill: lowest level }
export function forcedOn(ctx, key) {
  const pool = poolFor(ctx.cls, baseSlot(key));
  const out = {};
  for (const [s, lv] of Object.entries(ctx.picks[key] ?? {})) if (pool.includes(s) && Object.keys(out).length < 4) out[s] = Math.max(1, lv || 1);
  if (key === 'chalice') for (const s of ctx.pins) if (!(s in out) && !banned(ctx, key, s) && Object.keys(out).length < 4) out[s] = 1;
  return out;
}
const banned = (ctx, key, s) => !!ctx.bans[key]?.includes(s) && !(s in (ctx.picks[key] ?? {}));

// Each entry: use = levels counted towards the build, r = what the card must have, forced lines included.
function vectors(skills, max, plus, forced) {
  const pins = Object.keys(forced);
  const out = [];
  const cur = {};
  (function rec(i, n, extra) {
    if (n + pins.filter(p => !(p in cur)).length > 4) return;
    if (i === skills.length) {
      const v = { ...cur };
      for (const p of pins) v[p] = Math.max(v[p] ?? 0, forced[p]);
      out.push({ use: { ...cur }, r: v });
      return;
    }
    const s = skills[i];
    rec(i + 1, n, extra);
    for (let v = 1; v <= max[s] && extra + v - 1 <= plus; v++) {
      cur[s] = v;
      rec(i + 1, n + 1, extra + v - 1);
    }
    delete cur[s];
  })(0, 0, 0);
  return out;
}

// Exact search with pruning. needs: { pve: { skill: levels } }. Returns the best card per slot or null.
export function solve(ctx, loadouts, needs, deadline = Infinity) {
  const { cls, rules } = ctx;
  const plus = rules.grades.unique.maxPlus;
  const cap = Math.min(rules.effectCap, 1 + plus);
  const slotsOf = Object.fromEntries(cls.skills.map(({ id }) => [id, Object.keys(cls.pools).filter(s => cls.pools[s].includes(id)).length]));
  for (const l of loadouts) {
    let lines = 0;
    for (const [s, n] of Object.entries(needs[l])) {
      if (n > cap * slotsOf[s]) return { best: null };
      lines += Math.ceil(n / cap);
    }
    if (lines > 24) return { best: null };
  }
  const maxNeed = {};
  for (const l of loadouts) for (const [s, n] of Object.entries(needs[l])) if (n > 0) maxNeed[s] = Math.max(maxNeed[s] ?? 0, n);
  const U = Object.keys(maxNeed);
  const n = U.length;
  const group = U.map(s => ['compass', 'bell', 'mirror'].findIndex(slot => cls.pools[slot].includes(s))); // -1: Parchment-only actives
  const weight = [];
  const span = {};
  U.forEach((s, i) => { const g = group[i]; weight[i] = span[g] ?? 1; span[g] = weight[i] * (maxNeed[s] + 1); });
  const digits = r => U.map(s => Math.min(r[s] ?? 0, maxNeed[s]));
  const keyOf = (d, g) => { let k = 0; for (let i = 0; i < n; i++) if (group[i] === g) k += d[i] * weight[i]; return k; };
  const pack = d => ({ k: [keyOf(d, 0), keyOf(d, 1), keyOf(d, 2)], par: keyOf(d, -1) });
  const list = (key, limit) => {
    const shared = !key.includes('.');
    const pool = poolFor(cls, baseSlot(key));
    const skills = U.filter(s => pool.includes(s) && limit(s) > 0 && !banned(ctx, key, s));
    const seen = new Map();
    for (const { use, r } of vectors(skills, Object.fromEntries(skills.map(s => [s, Math.min(limit(s), cap)])), plus, forcedOn(ctx, key))) {
      const o = option(ctx, key, r);
      if (!o) continue;
      const d = digits(shared ? r : use);
      const id = d.join();
      if (!seen.has(id) || seen.get(id).o.score > o.score) seen.set(id, { o, d, score: o.score, ...pack(d) });
    }
    return [...seen.values()].sort((a, b) => a.score - b.score);
  };
  const P = list('parchment', s => maxNeed[s]);
  const C = list('chalice', s => maxNeed[s]);
  if (!P.length || !C.length) return { best: null };
  const per = {};
  let floor = 0;
  for (const l of loadouts) {
    const lim = s => needs[l][s] ?? 0;
    const maps = ['compass', 'bell', 'mirror'].map((slot, g) => {
      const items = list(`${l}.${slot}`, lim);
      return { min: items[0]?.score ?? Infinity, map: new Map(items.map(x => [x.k[g], x])) };
    });
    const scales = list(`${l}.scales`, lim);
    if (!scales.length || maps.some(m => !m.map.size)) return { best: null };
    const byPar = new Map();
    for (const s of scales) byPar.set(s.par, [...(byPar.get(s.par) ?? []), s]);
    const rest = maps[0].min + maps[1].min + maps[2].min;
    per[l] = { need: digits(needs[l]), maps, byPar, rest, span: [span[0] ?? 1, span[1] ?? 1, span[2] ?? 1], cache: new Map(), min: rest + scales[0].score };
    floor += per[l].min;
  }
  const res = new Array(n);
  const slots = U.map((s, i) => (group[i] > 0 ? 2 : group[i] === 0 ? 2 : 1)); // cards left for a skill after Parchment and Chalice
  const active = group.map(g => g < 1);
  const finish = l => {
    const L = per[l];
    const q = pack(res);
    const id = ((q.par * L.span[0] + q.k[0]) * L.span[1] + q.k[1]) * L.span[2] + q.k[2];
    if (L.cache.has(id)) return L.cache.get(id);
    let best = null;
    for (const s of L.byPar.get(q.par) ?? []) {
      if (best && s.score + L.rest >= best.score) break;
      let ok = true;
      for (let i = 0; i < n; i++) if (s.d[i] > res[i]) { ok = false; break; }
      if (!ok) continue;
      let score = s.score;
      const picks = [];
      for (let g = 0; g < 3; g++) {
        const m = L.maps[g].map.get(q.k[g] - s.k[g]);
        if (!m) { ok = false; break; }
        score += m.score;
        picks.push(m.o);
      }
      if (ok && (!best || score < best.score)) best = { score, picks: [...picks, s.o] };
    }
    L.cache.set(id, best);
    return best;
  };
  let best = null;
  let steps = 0;
  let truncated = false;
  outer: for (const p of P) {
    if (best && p.score + C[0].score + floor >= best.score) break;
    for (const c of C) {
      if (best && p.score + c.score + floor >= best.score) break;
      if ((++steps & 255) === 0 && Date.now() > deadline) { truncated = true; break outer; }
      let score = p.score + c.score;
      const cards = [p.o, c.o];
      let ok = true;
      for (const l of loadouts) {
        const need = per[l].need;
        // What is left must fit on Compass and Scales (actives) and on Scales, Bell and Mirror (passives).
        let sumA = 0; let sumP = 0; let linesA = 0;
        for (let i = 0; i < n; i++) {
          const v = need[i] - p.d[i] - c.d[i];
          res[i] = v > 0 ? v : 0;
          if (v <= 0) continue;
          if (v > cap * slots[i]) { ok = false; break; }
          if (active[i]) { sumA += v; linesA += v > cap ? 2 : 1; } else sumP += v;
        }
        if (!ok || sumA > 2 * (4 + plus) || linesA > 8 || sumA + sumP > 4 * (4 + plus)) { ok = false; break; }
        const part = finish(l);
        if (!part) { ok = false; break; }
        score += part.score;
        cards.push(...part.picks);
      }
      if (ok && (!best || score < best.score)) best = { score, cards };
    }
  }
  return { best, truncated };
}

// Levels a card is sure to give once its step is done.
export function levelsAfter(o, cur) {
  if (o.action === 'keep') return cardLevels(cur);
  if (o.action === 'enhance' || o.action === 'redistribute') {
    const out = { ...o.r };
    for (const e of cur.effects) out[e.skill] = Math.max(out[e.skill] ?? 0, o.action === 'enhance' && !o.rolls ? e.lv : 1);
    return out;
  }
  return { ...o.r };
}

function expectedMaxClaims(claims) {
  const q = claims.map(c => 1 / c);
  if (!q.length) return 0;
  let sum = 0;
  for (let i = 0; i < 100000; i++) {
    const term = 1 - q.reduce((a, x) => a * (1 - (1 - x) ** i), 1);
    sum += term;
    if (term < 1e-7) break;
  }
  return sum;
}

// Skills gain extra Combat Power at these levels.
export const MILESTONES = [[16, 5], [20, 7]];
const TIER_WEIGHT = { must: 5, important: 4, bonus: 3, none: 1 };

function worth(level, t, passive) {
  const w = TIER_WEIGHT[t?.tier ?? 'none'] + (passive ? 0.1 : 0);
  const top = Math.max(20, t?.target ?? 0);
  let v = w * Math.min(level, top) + 0.1 * Math.max(0, level - top);
  for (const [at, bonus] of MILESTONES) if (level >= at) v += bonus * (t ? 1.3 : 1);
  return v;
}

// Best full card: exactly `lines` skills, at least the needed levels, `sum` levels in all.
function bestSplit(options, lines, sum) {
  let states = new Map([['0,0', { n: 0, s: 0, v: 0, pick: {} }]]);
  for (const { skill, min, max, gain, fixed } of options) {
    const next = fixed ? new Map() : new Map(states);
    for (const st of states.values()) {
      if (st.n === lines) continue;
      for (let lv = min; lv <= max && st.s + lv <= sum; lv++) {
        const k = `${st.n + 1},${st.s + lv}`;
        const v = st.v + gain(lv);
        if (!next.has(k) || next.get(k).v < v) next.set(k, { n: st.n + 1, s: st.s + lv, v, pick: { ...st.pick, [skill]: lv } });
      }
    }
    states = next;
  }
  return states.get(`${lines},${sum}`)?.pick ?? null;
}

// Gives every card its full set of lines and levels (c.split). Needed levels stay; the rest goes
// where it helps most: skills you ranked first, then ones that reach 16 or 20.
function fillCards(ctx, cards, loadouts, targets, inBuild) {
  const { cls, rules, character } = ctx;
  const { maxPlus } = rules.grades.unique;
  const ring = ringLevels(character);
  const tOf = (l, s) => targets.find(t => t.loadout === l && t.skill === s);
  const flexible = [];
  for (const c of cards) {
    const cur = cardAt(character, c.key);
    c.split = { ...c.after };
    if (c.action === 'keep' || (cur && c.action === 'enhance' && cur.grade !== 'unique')) continue;
    const own = c.action === 'enhance' || c.action === 'redistribute';
    if (own && cur.effects.length !== 4) continue;
    flexible.push({ c, own, cur });
  }
  flexible.sort((a, b) => poolFor(cls, a.c.slot).length - poolFor(cls, b.c.slot).length);
  // Two passes, so that cards can finish a level another card started.
  for (let pass = 0; pass < 2; pass++) {
    for (const { c, own, cur } of flexible) {
      const mine = loadouts.filter(l => inBuild(c, l));
      const rest = (l, s) => baseLevel(character, s, cls) + (ring[s] ?? 0)
        + cards.reduce((a, x) => a + (x !== c && inBuild(x, l) ? x.split[s] ?? 0 : 0), 0);
      const skills = own ? cur.effects.map(e => e.skill) : poolFor(cls, c.slot).filter(s => s in c.r || !banned(ctx, c.key, s));
      const options = skills.map(skill => {
        const passive = cls.byId.get(skill)?.type === 'passive';
        const from = mine.map(l => [rest(l, skill), tOf(l, skill)]);
        const gain = lv => from.reduce((a, [n, t]) => a + worth(n + lv, t, passive) - worth(n, t, passive), 0);
        return { skill, min: Math.max(1, c.after[skill] ?? 1), max: rules.effectCap, gain, fixed: own || skill in c.r };
      });
      c.split = bestSplit(options, 4, 4 + maxPlus) ?? c.split;
    }
  }
}

export function planBuild(input) {
  const { cls, rules, character } = input;
  const loadouts = LOADOUTS.filter(l => input.presets[l]);
  const pins = (input.pins ?? []).filter(s => cls.byId.has(s)).slice(0, 4);
  const ctx = { ...input, pins, picks: input.picks ?? {}, bans: input.bans ?? {}, memo: new Map() };
  const started = Date.now();
  let truncated = false;
  const all = loadouts.flatMap(l => targetsFor(input, l));
  const rank = { must: 0, important: 1 };
  const wanted = all.filter(t => t.tier in rank && t.need > 0).sort((a, b) => rank[a.tier] - rank[b.tier] || a.order - b.order);
  const attempt = list => {
    const needs = Object.fromEntries(loadouts.map(l => [l, Object.fromEntries(list.filter(t => t.loadout === l).map(t => [t.skill, t.need]))]));
    const r = solve(ctx, loadouts, needs, Date.now() + SOLVE_MS);
    truncated ||= !!r.truncated;
    return r.best;
  };
  let chosen = wanted;
  let best = attempt(chosen);
  if (!best) {
    chosen = wanted.filter(t => t.tier === 'must');
    best = attempt(chosen);
    if (!best) { chosen = []; best = attempt(chosen); }
    if (!best) {
      // Hand-picked levels that no card can have: keep the skills, drop the levels.
      ctx.picks = Object.fromEntries(Object.entries(ctx.picks).map(([k, v]) => [k, Object.fromEntries(Object.keys(v).map(s => [s, 0]))]));
      best = attempt(chosen);
    }
    for (const t of wanted.filter(x => !chosen.includes(x))) {
      // The full level first, then the highest level that still fits.
      for (let need = t.need; need >= 1; need--) {
        if (Date.now() - started > TOTAL_MS) { truncated = true; break; }
        const list = [...chosen, { ...t, need }];
        const b = attempt(list);
        if (b) { chosen = list; best = b; break; }
      }
    }
  }
  if (!best) return { loadouts, cards: [], levels: {}, totals: null };
  const cards = best.cards.map(o => ({ ...o, after: levelsAfter(o, cardAt(character, o.key)) }));
  const inBuild = (c, l) => !c.key.includes('.') || c.key.startsWith(`${l}.`);
  fillCards(ctx, cards, loadouts, all, inBuild);
  const levels = Object.fromEntries(loadouts.map(l => [l, Object.fromEntries(cls.skills.map(({ id }) => {
    const t = all.find(x => x.loadout === l && x.skill === id);
    const arcana = cards.filter(c => inBuild(c, l)).reduce((a, c) => a + (c.after[id] ?? 0), 0);
    const total = baseLevel(character, id, cls) + (ringLevels(character)[id] ?? 0) + arcana;
    const best = total - arcana + cards.filter(c => inBuild(c, l)).reduce((a, c) => a + (c.split[id] ?? 0), 0);
    return [id, { arcana, total, best, met: !t ? null : t.target == null ? arcana > 0 : total >= t.target }];
  }))]));
  const missed = all.filter(t => t.tier in rank && !levels[t.loadout][t.skill].met).map(t => ({ ...t, total: levels[t.loadout][t.skill].total }));
  const totals = cards.reduce((a, c) => ({ crystal: a.crystal + c.cost.crystal, kinah: a.kinah + c.cost.kinah }), { crystal: 0, kinah: 0 });
  totals.claims = expectedMaxClaims(cards.filter(c => c.acq?.kind === 'drop').map(c => c.acq.claims));
  return { loadouts, cards, levels, missed, totals, truncated };
}
