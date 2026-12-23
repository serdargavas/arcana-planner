import { SHARED_SLOTS, LOADOUT_SLOTS } from './rules.js';

export const TIERS = ['must', 'important', 'bonus', 'none'];

export function slotKeysFor(loadout) {
  return [...SHARED_SLOTS, ...LOADOUT_SLOTS.map(s => `${loadout}.${s}`)];
}

export function baseSlot(key) {
  return key.includes('.') ? key.split('.')[1] : key;
}

export function cardAt(character, key) {
  if (!key.includes('.')) return character.shared?.[key] ?? null;
  const [loadout, slot] = key.split('.');
  return character.loadouts?.[loadout]?.[slot] ?? null;
}

export function cardLevels(card) {
  const out = {};
  for (const e of card?.effects ?? []) if (e.skill) out[e.skill] = (out[e.skill] ?? 0) + e.lv;
  return out;
}

export function ringLevels(character) {
  const out = {};
  for (const ring of character.rings ?? []) {
    for (const line of ring.lines ?? []) {
      if (line.kind === 'skill' && line.skill) out[line.skill] = (out[line.skill] ?? 0) + (line.lv ?? 1);
    }
  }
  return out;
}

export function loadoutLevels(character, loadout, cls) {
  const ringLv = ringLevels(character);
  const cardLv = {};
  for (const key of slotKeysFor(loadout)) {
    for (const [s, v] of Object.entries(cardLevels(cardAt(character, key)))) cardLv[s] = (cardLv[s] ?? 0) + v;
  }
  const base = {}, ring = {}, card = {}, total = {};
  for (const { id } of cls.skills) {
    base[id] = baseLevel(character, id, cls);
    ring[id] = ringLv[id] ?? 0;
    card[id] = cardLv[id] ?? 0;
    total[id] = base[id] + ring[id] + card[id];
  }
  return { base, ring, card, total };
}

// Until a base level is entered, actives count as 14 and passives as 10.
export function baseLevel(character, id, cls) {
  return character.base?.[id] ?? (cls.byId.get(id)?.type === 'active' ? 14 : 10);
}

// The skill table shows one ring number per skill; it is kept as one line on the first ring.
export function setRingLevel(character, skill, lv) {
  for (const r of character.rings) r.lines = r.lines.filter(l => !(l.kind === 'skill' && l.skill === skill));
  if (lv > 0) character.rings[0].lines.push({ kind: 'skill', skill, lv });
}
