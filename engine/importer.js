import { SLOTS, LOADOUT_SLOTS } from './rules.js';
import { slotKeysFor, cardAt, cardLevels, ringLevels } from './score.js';

const SET_WORDS = { vigor: 'vigor', magic: 'magic', punishment: 'punishment', protection: 'protection', indomitability: 'indomitable' };
const GRADES = { unique: 'unique', legend: 'epic', epic: 'epic', rare: 'rare', common: 'common' };
const ARCANA_POS = { 41: 'chalice', 42: 'parchment', 43: 'compass', 44: 'bell', 45: 'mirror', 46: 'scales' };
const RING_POS = [13, 14];

export function parseCardName(name) {
  const m = /^(\w+) of (\w+)$/i.exec(String(name ?? '').trim());
  if (!m) return null;
  const slot = m[1].toLowerCase();
  const set = SET_WORDS[m[2].toLowerCase()];
  return SLOTS.includes(slot) && set ? { slot, set } : null;
}

function findSkill(cls, id, name) {
  return cls.byGameId.get(id) ?? cls.byName.get(String(name ?? '').toLowerCase()) ?? null;
}

const okItem = item => item && !item.status && typeof item === 'object';

export function parseImport(json, cls) {
  if (json?.source !== 'aion2-arcana-export') throw new Error('This text is not an AION2 export.');
  const warnings = [];
  const learned = {};
  const uncertain = new Set();
  const list = json.equipment?.equipment?.equipmentList ?? [];
  const items = json.items ?? {};
  const className = json.character?.className;
  if (className && className !== cls.name) warnings.push(`Character class is ${className}, but the loaded class data is ${cls.name}.`);

  const cards = Object.fromEntries(SLOTS.map(s => [s, null]));
  for (const eq of list) {
    const slot = ARCANA_POS[eq.slotPos];
    if (!slot) continue;
    const item = items[eq.slotPos];
    const parsed = parseCardName(okItem(item) ? item.name : eq.name);
    if (!parsed) {
      warnings.push(`Unknown card: ${eq.name}.`);
      continue;
    }
    const src = okItem(item) ? item : eq;
    const card = {
      slot,
      set: parsed.set,
      grade: GRADES[String(src.grade ?? '').toLowerCase()] ?? 'unique',
      plus: src.enchantLevel ?? 0,
      effects: [],
    };
    if (!okItem(item) || !Array.isArray(item.subSkills)) {
      card.detailMissing = true;
      warnings.push(`${eq.name}: details could not be read, enter the effects by hand.`);
      for (const s of cls.pools[slot] ?? []) uncertain.add(s);
    } else {
      for (const sub of item.subSkills) {
        const sk = findSkill(cls, sub.id, sub.name);
        if (!sk) {
          warnings.push(`${eq.name}: unknown skill "${sub.name}".`);
          continue;
        }
        card.effects.push({ skill: sk.id, lv: sub.level });
        if (!(cls.pools[slot] ?? []).includes(sk.id)) {
          (learned[slot] ??= []).push(sk.id);
          warnings.push(`${sk.name} was added to the ${slot} pool.`);
        }
      }
    }
    cards[slot] = card;
  }

  const rings = RING_POS.map((pos, i) => {
    const eq = list.find(e => e.slotPos === pos);
    const item = items[pos];
    const lines = [];
    if (okItem(item)) {
      for (const st of item.subStats ?? []) lines.push({ kind: 'stat', label: `${st.name} ${st.value}` });
      for (const sub of item.subSkills ?? []) {
        const sk = findSkill(cls, sub.id, sub.name);
        if (sk) lines.push({ kind: 'skill', skill: sk.id, lv: sub.level });
        else warnings.push(`${eq?.name ?? 'Ring'}: unknown skill "${sub.name}".`);
      }
    } else if (eq) {
      warnings.push(`${eq.name}: ring details could not be read, enter the lines by hand.`);
      for (const s of cls.actives) uncertain.add(s);
    }
    return { name: eq?.name ?? `Ring ${i + 1}`, lines };
  });

  const total = {};
  for (const s of json.equipment?.skill?.skillList ?? []) {
    if (s.category !== 'Active' && s.category !== 'Passive') continue;
    const sk = findSkill(cls, s.id, s.name);
    if (!sk) {
      warnings.push(`Unknown skill: ${s.name}.`);
      continue;
    }
    total[sk.id] = s.skillLevel;
  }
  const minus = {};
  for (const c of Object.values(cards)) for (const e of c?.effects ?? []) minus[e.skill] = (minus[e.skill] ?? 0) + e.lv;
  for (const r of rings) for (const l of r.lines) if (l.kind === 'skill') minus[l.skill] = (minus[l.skill] ?? 0) + l.lv;
  const base = {};
  for (const [s, t] of Object.entries(total)) base[s] = Math.max(0, t - (minus[s] ?? 0));

  return { base, cards, rings, warnings, learned, uncertain: [...uncertain], totals: total, meta: json.character ?? {} };
}

export function applyImport(save, parsed, loadout) {
  const next = structuredClone(save);
  const ch = next.character;
  ch.base = { ...parsed.base };
  ch.rings = structuredClone(parsed.rings);
  ch.uncertain = [...parsed.uncertain];
  delete ch.sample;
  ch.imported = { totals: { ...parsed.totals }, loadout };
  ch.shared.chalice = structuredClone(parsed.cards.chalice);
  ch.shared.parchment = structuredClone(parsed.cards.parchment);
  for (const s of LOADOUT_SLOTS) ch.loadouts[loadout][s] = structuredClone(parsed.cards[s]);
  for (const [slot, ids] of Object.entries(parsed.learned)) {
    next.learnedPools[slot] = [...new Set([...(next.learnedPools[slot] ?? []), ...ids])];
  }
  return next;
}

export function recomputeBase(character) {
  const imp = character.imported;
  if (!imp?.totals) return null;
  const minus = { ...ringLevels(character) };
  for (const key of slotKeysFor(imp.loadout)) {
    for (const [s, v] of Object.entries(cardLevels(cardAt(character, key)))) minus[s] = (minus[s] ?? 0) + v;
  }
  return Object.fromEntries(Object.entries(imp.totals).map(([s, t]) => [s, Math.max(0, t - (minus[s] ?? 0))]));
}
