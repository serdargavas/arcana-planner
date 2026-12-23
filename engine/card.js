export const EXP_FRAC = [0, 6000, 18000, 42000, 90000, 186000].map(x => x / 186000);

export function choose(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

export function hypergeomAllPresent(M, draws, u) {
  if (u <= 0) return 1;
  if (draws < u || M < draws || M < u) return 0;
  return choose(M - u, draws - u) / choose(M, draws);
}

export function incrementDist(levels, n, cap) {
  let dist = new Map([[levels.join(','), 1]]);
  for (let step = 0; step < n; step++) {
    const next = new Map();
    for (const [key, p] of dist) {
      const lv = key.split(',').map(Number);
      const eligible = [];
      for (let i = 0; i < lv.length; i++) if (lv[i] < cap) eligible.push(i);
      if (!eligible.length) {
        next.set(key, (next.get(key) ?? 0) + p);
        continue;
      }
      for (const i of eligible) {
        const nl = lv.slice();
        nl[i] += 1;
        const k = nl.join(',');
        next.set(k, (next.get(k) ?? 0) + p / eligible.length);
      }
    }
    dist = next;
  }
  return dist;
}

const memo = new Map();

export function pMeet(req, start, n, cap) {
  const key = `${req}|${start}|${n}|${cap}`;
  const hit = memo.get(key);
  if (hit !== undefined) return hit;
  let p = 0;
  for (const [k, pr] of incrementDist(start, n, cap)) {
    const lv = k.split(',').map(Number);
    if (req.every((r, i) => lv[i] >= r)) p += pr;
  }
  memo.set(key, p);
  return p;
}

export function validNeed(need, rules) {
  const v = Object.values(need);
  if (v.length > 4) return false;
  if (v.some(x => !Number.isInteger(x) || x < 1 || x > rules.effectCap)) return false;
  return v.reduce((a, x) => a + x - 1, 0) <= rules.grades.unique.maxPlus;
}

export function freshProb(need, rules) {
  const req = Object.values(need).sort((a, b) => b - a);
  if (!req.length) return 1;
  if (!validNeed(need, rules)) return 0;
  return pMeet(req, [1, 1, 1, 1], rules.grades.unique.maxPlus, rules.effectCap);
}

export function enhanceSteps(rules, grade, plus, effectCount) {
  const g = rules.grades[grade];
  const remaining = Math.max(0, g.maxPlus - plus);
  const adds = Math.min(remaining, Math.max(0, 4 - effectCount));
  return { adds, incs: remaining - adds };
}

export function cardMeetProb(card, need, rules) {
  if (!rules.grades[card.grade]) return 0;
  const needSkills = Object.keys(need);
  if (needSkills.some(s => !card.effects.some(e => e.skill === s))) return 0;
  const needLv = needSkills.map(s => card.effects.find(e => e.skill === s).lv);
  const otherLv = card.effects.filter(e => !(e.skill in need)).map(e => e.lv);
  const { adds, incs } = enhanceSteps(rules, card.grade, card.plus, card.effects.length);
  const start = [...needLv, ...otherLv, ...Array(adds).fill(1)];
  return pMeet(needSkills.map(s => need[s]), start, incs, rules.effectCap);
}

export function cardMeets(card, need) {
  return Object.entries(need).every(([s, l]) => (card.effects.find(e => e.skill === s)?.lv ?? 0) >= l);
}

export function expectedRolls(p0, pr) {
  if (p0 >= 1) return 0;
  if (pr <= 0) return Infinity;
  return (1 - p0) / pr;
}
