import { mergeRules, DEFAULT_RULES, LOADOUTS, LOADOUT_SLOTS, SHARED_SLOTS, SET_IDS } from './rules.js';
import { withLearnedPools } from './classdata.js';

export const STORAGE_KEY = 'aion2-arcana-planner';
export const SAVE_VERSION = 1;

export function emptyCharacter(classId = 'gladiator') {
  return {
    classId,
    base: {},
    rings: [{ name: 'Ring 1', lines: [] }, { name: 'Ring 2', lines: [] }],
    shared: { chalice: null, parchment: null },
    loadouts: Object.fromEntries(LOADOUTS.map(l => [l, Object.fromEntries(LOADOUT_SLOTS.map(s => [s, null]))])),
  };
}

export function defaultSave(cls) {
  return {
    version: SAVE_VERSION,
    character: emptyCharacter(cls.id),
    presets: structuredClone(cls.defaultPresets),
    active: { pve: 'pve', pvp: 'pvp' },
    planTogether: false,
    solo: null, // 'pve' or 'pvp' when only that build is used
    pins: defaultPins(cls),
    picks: {},
    bans: {},
    rules: mergeRules({}),
    budget: { crystal: null, kinah: null, energy: null },
    learnedPools: {},
  };
}

// Skills that must be on the Chalice, 4 at most.
export const defaultPins = cls => [...(cls.defaultCardPassives?.chalice ?? [])];

// Changes made by hand to the planned cards, per slot key. picks: { key: { skill: level or 0 for any } }, bans: { key: [skill] }
const entries = v => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : []);
const readPicks = (raw, cls) => Object.fromEntries(entries(raw).map(([k, v]) => [k, Object.fromEntries(entries(v).filter(([s]) => cls.byId.has(s)).map(([s, lv]) => [s, Number.isInteger(lv) ? Math.max(0, Math.min(6, lv)) : 0]))]));
const readBans = (raw, cls) => Object.fromEntries(entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v.filter(s => cls.byId.has(s)) : []]));

// Older saves kept the Chalice passives in cardPassives.chalice.
function readPins(raw, cls) {
  const list = Array.isArray(raw.pins) ? raw.pins : raw.cardPassives?.chalice;
  return Array.isArray(list) ? list.filter(s => cls.byId.has(s)).slice(0, 4) : defaultPins(cls);
}

// v2–v3 kuralları korunur; redistribute sınırı yükseldi, bir skill kartta en fazla +4 olur.
function upgradeRules(r) {
  if (r?.version === DEFAULT_RULES.version) return r;
  if (r?.version === 2 || r?.version === 3) {
    return { ...r, version: DEFAULT_RULES.version, effectCap: DEFAULT_RULES.effectCap, maxRolls: Math.max(r.maxRolls ?? 0, DEFAULT_RULES.maxRolls) };
  }
  return {};
}

function fixActive(save) {
  for (const l of LOADOUTS) {
    if (!save.presets.some(p => p.id === save.active[l])) {
      save.active[l] = save.presets.find(p => p.loadout === l)?.id ?? null;
    }
  }
  return save;
}

export function migrate(raw, cls) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Could not read the save: not a JSON object.');
  if (raw.version !== SAVE_VERSION) throw new Error(`Unsupported save version: ${raw.version ?? 'none'}.`);
  const d = defaultSave(cls);
  const ch = raw.character ?? {};
  return fixActive({
    version: SAVE_VERSION,
    character: {
      ...d.character,
      ...ch,
      base: { ...ch.base },
      shared: { ...d.character.shared, ...ch.shared },
      loadouts: Object.fromEntries(LOADOUTS.map(l => [l, { ...d.character.loadouts[l], ...ch.loadouts?.[l] }])),
      rings: Array.isArray(ch.rings) && ch.rings.length === 2 ? ch.rings : d.character.rings,
    },
    presets: Array.isArray(raw.presets) && raw.presets.length ? raw.presets : d.presets,
    active: { ...d.active, ...raw.active },
    planTogether: raw.planTogether === true && !LOADOUTS.includes(raw.solo),
    solo: LOADOUTS.includes(raw.solo) ? raw.solo : null,
    pins: readPins(raw, cls),
    picks: readPicks(raw.picks, cls),
    bans: readBans(raw.bans, cls),
    // Kural sürümü değiştiyse eski (yanlış) varsayımlar taşınmaz.
    rules: mergeRules(upgradeRules(raw.rules)),
    budget: { ...d.budget, ...raw.budget },
    learnedPools: raw.learnedPools && typeof raw.learnedPools === 'object' ? raw.learnedPools : {},
  });
}

export function loadSave(storage, cls) {
  if (!storage) return { save: defaultSave(cls), persistent: false };
  let text;
  try {
    text = storage.getItem(STORAGE_KEY);
  } catch {
    return { save: defaultSave(cls), persistent: false };
  }
  if (!text) return { save: defaultSave(cls), persistent: true };
  try {
    return { save: migrate(JSON.parse(text), cls), persistent: true };
  } catch (e) {
    const msg = e instanceof SyntaxError ? 'Could not read the save: broken JSON.' : e.message;
    return { save: defaultSave(cls), persistent: true, error: msg };
  }
}

export function writeSave(storage, save) {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function exportCode(save) {
  return JSON.stringify(save);
}

// Someone else's build is untrusted: every value is rebuilt from known ids and bounded numbers.
export function cleanShared(raw, cls) {
  const save = migrate(raw, cls);
  const int = (v, lo, hi, d = lo) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : d);
  const known = s => typeof s === 'string' && cls.byId.has(s);
  const text = (v, d) => (typeof v === 'string' && v.trim() ? v.slice(0, 60) : d);
  const card = (c, slot) => {
    if (!c || typeof c !== 'object' || !SET_IDS.includes(c.set)) return null;
    const seen = new Set();
    return {
      slot, set: c.set, grade: ['unique', 'epic', 'rare', 'common'].includes(c.grade) ? c.grade : 'unique', plus: int(c.plus, 0, 5),
      effects: (Array.isArray(c.effects) ? c.effects : []).filter(e => known(e?.skill) && !seen.has(e.skill) && seen.add(e.skill)).slice(0, 4).map(e => ({ skill: e.skill, lv: int(e.lv, 1, 6) })),
    };
  };
  const cards = (o, slots) => Object.fromEntries(slots.map(s => [s, card(o?.[s], s)]));
  const ch = save.character;
  const d = defaultSave(cls);
  const presets = save.presets.slice(0, 40).filter(p => p && LOADOUTS.includes(p.loadout)).map((p, i) => ({
    id: `p${i}`, was: p.id, name: text(p.name, 'Preset'), loadout: p.loadout,
    sets: { two: SET_IDS.includes(p.sets?.two) ? p.sets.two : '', four: SET_IDS.includes(p.sets?.four) ? p.sets.four : '' },
    skills: Object.fromEntries(entries(p.skills).filter(([s]) => known(s)).map(([s, c]) => [s, { target: c?.target == null ? null : int(c.target, 1, 40), tier: ['must', 'important', 'bonus'].includes(c?.tier) ? c.tier : 'none' }])),
  }));
  for (const l of LOADOUTS) if (!presets.some(p => p.loadout === l)) presets.push(structuredClone(d.presets.find(p => p.loadout === l)));
  const active = Object.fromEntries(LOADOUTS.map(l => [l, (presets.find(p => p.loadout === l && p.was === save.active[l]) ?? presets.find(p => p.loadout === l)).id]));
  for (const p of presets) delete p.was;
  const keys = [...SHARED_SLOTS, ...LOADOUTS.flatMap(l => LOADOUT_SLOTS.map(s => `${l}.${s}`))];
  const only = o => Object.fromEntries(Object.entries(o).filter(([k]) => keys.includes(k)));
  const num = (def, v) => (typeof def === 'number' ? (typeof v === 'number' && v >= 0 && v <= 1e9 ? v : def)
    : Array.isArray(def) ? def.map((x, i) => num(x, v?.[i]))
      : def && typeof def === 'object' ? Object.fromEntries(Object.entries(def).map(([k, x]) => [k, num(x, v?.[k])])) : def);
  const rules = num(DEFAULT_RULES, save.rules);
  rules.version = DEFAULT_RULES.version;
  rules.effectCap = int(rules.effectCap, 1, 6);
  return {
    ...d, presets, active,
    character: {
      ...d.character,
      base: Object.fromEntries(entries(ch.base).filter(([s]) => known(s)).map(([s, v]) => [s, int(v, 0, 40)])),
      rings: ch.rings.map((r, i) => ({ name: `Ring ${i + 1}`, lines: (Array.isArray(r?.lines) ? r.lines : []).filter(x => x?.kind === 'skill' && known(x.skill)).slice(0, 12).map(x => ({ kind: 'skill', skill: x.skill, lv: int(x.lv, 1, 12) })) })),
      shared: cards(ch.shared, SHARED_SLOTS),
      loadouts: Object.fromEntries(LOADOUTS.map(l => [l, cards(ch.loadouts[l], LOADOUT_SLOTS)])),
    },
    planTogether: save.planTogether, solo: save.solo, pins: save.pins, picks: only(save.picks), bans: only(save.bans), rules,
    learnedPools: Object.fromEntries(entries(save.learnedPools).filter(([s, v]) => [...SHARED_SLOTS, ...LOADOUT_SLOTS].includes(s) && Array.isArray(v)).map(([s, v]) => [s, [...new Set(v.filter(known))]])),
  };
}

export function importCode(text, cls) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('The pasted text is not JSON.');
  }
  return migrate(raw, cls);
}

export function presetById(save, id) {
  return save.presets.find(p => p.id === id) ?? null;
}

export function uniquePresetId(save, base) {
  if (!presetById(save, base)) return base;
  let i = 2;
  while (presetById(save, `${base}-${i}`)) i++;
  return `${base}-${i}`;
}

export function setCard(character, key, card) {
  if (!key.includes('.')) {
    character.shared[key] = card;
    return;
  }
  const [loadout, slot] = key.split('.');
  character.loadouts[loadout][slot] = card;
}

// loadout: the build on screen. The other one joins only when both are planned together.
export function planInputFrom(save, cls, loadout) {
  const presets = {};
  for (const l of LOADOUTS) presets[l] = save.planTogether || l === loadout ? presetById(save, save.active[l]) : null;
  return {
    cls: withLearnedPools(cls, save.learnedPools),
    rules: mergeRules(save.rules),
    character: save.character,
    presets,
    pins: save.pins,
    picks: save.picks,
    bans: save.bans,
  };
}
