export const SLOTS = ['chalice', 'parchment', 'compass', 'bell', 'mirror', 'scales'];
export const SHARED_SLOTS = ['chalice', 'parchment'];
export const LOADOUT_SLOTS = ['compass', 'bell', 'mirror', 'scales'];
export const LOADOUTS = ['pve', 'pvp'];
export const SET_IDS = ['protection', 'punishment', 'indomitable', 'vigor', 'magic'];
export const INF = Object.freeze({ crystal: Infinity, kinah: Infinity, energy: Infinity });
export const ZERO = Object.freeze({ crystal: 0, kinah: 0, energy: 0 });

export const DEFAULT_RULES = {
  version: 4,
  // Kart 4 skill ile +1'den başlar; her enhance rastgele bir skill'e +1 ekler (+5'te toplam 9).
  effectCap: 4,
  grades: {
    unique: { startEffects: 4, maxPlus: 5 },
    epic: { startEffects: 3, maxPlus: 4 },
  },
  // Transmute sıfırdan +0 Unique üretir; her filtre bir skill'i garanti eder, kalanlar rastgele.
  transmute: [
    { filters: 1, crystal: 10, kinah: 2000000 },
    { filters: 2, crystal: 30, kinah: 5000000 },
    { filters: 3, crystal: 50, kinah: 8000000 },
    { filters: 4, crystal: 70, kinah: 11000000 },
  ],
  redist: { crystal: 2, kinah: 100000 },
  enhanceKinah: { unique: 421000, epic: 200000 },
  temple: {
    energyPerClaim: 40,
    uniquePerClaim: 2.5,
    slotWeight: { chalice: 0.125, scales: 0.125, parchment: 0.1875, compass: 0.1875, bell: 0.1875, mirror: 0.1875 },
    setCount: 3,
  },
  ring: { skillLineP: 0.2, rollKinah: 1500000, lineLevel: 1 },
  activeBase: 14,
  claimLimit: 20,
  claimWeight: 0.5,
  maxRolls: 150,
  searchCap: 20000000,
};

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

export function mergeRules(overrides = {}) {
  const merge = (base, over) => {
    if (over === undefined) return structuredClone(base);
    if (!isObj(base) || !isObj(over)) return structuredClone(over);
    const out = {};
    for (const k of Object.keys(base)) out[k] = merge(base[k], over[k]);
    return out;
  };
  return merge(DEFAULT_RULES, overrides ?? {});
}

export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export function setPath(obj, path, value) {
  const keys = path.split('.');
  let o = obj;
  for (const k of keys.slice(0, -1)) {
    if (o[k] == null || typeof o[k] !== 'object') o[k] = {};
    o = o[k];
  }
  o[keys.at(-1)] = value;
  return obj;
}

export function transmuteCost(rules, filters) {
  const row = rules.transmute.find(r => r.filters === filters);
  if (!row) throw new Error(`The transmute table has no row for ${filters} filters`);
  return { crystal: row.crystal, kinah: row.kinah, energy: 0 };
}

export function addCost(a, b) {
  return { crystal: a.crystal + b.crystal, kinah: a.kinah + b.kinah, energy: a.energy + b.energy };
}

export function isFiniteCost(c) {
  return Number.isFinite(c.crystal) && Number.isFinite(c.kinah) && Number.isFinite(c.energy);
}
