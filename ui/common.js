export { fmtNum, fmtKinah, fmtPct } from '../engine/format.js';

export const SLOT_NAMES = { chalice: 'Chalice', parchment: 'Parchment', compass: 'Compass', bell: 'Bell', mirror: 'Mirror', scales: 'Scales' };
// card: the word on the card's name. two and four: set bonuses, from community data.
export const SETS = {
  punishment: { card: 'Punishment', short: 'Punish', name: 'Punishing Overture', two: '5% PvE Damage Tolerance', four: '100 PvE Attack and 5% Boss Damage at 70% HP or more' },
  indomitable: { card: 'Indomitability', short: 'Indom.', name: 'Indomitable Dedication', two: '5% PvP Damage Tolerance', four: 'after crowd control, 50% PvP Damage Tolerance for 5 s' },
  protection: { card: 'Protection', short: 'Protect', name: 'Protected Soul', two: '5% Restoration', four: '10% Status Resist and a 10,000 shield at 30% HP or less' },
  vigor: { card: 'Vigor', short: 'Vigor', name: 'Primal Vigor', two: '60 PvE Attack at 70% HP or more', four: '150 PvE Attack at 70% HP or more' },
  magic: { card: 'Magic', short: 'Magic', name: 'Magic Armor', two: '1,500 MP back at 20% MP or less', four: '1,000 PvE Defense at 50% MP or more' },
};
export const TIERS = [['must', 'Must'], ['important', 'Want'], ['bonus', 'Extra'], ['none', 'Off']];
export const LOADOUT_NAMES = { pve: 'PvE', pvp: 'PvP' };
export const GRADES = { unique: ['Unique', 5], epic: ['Epic', 4], rare: ['Rare', 3], common: ['Common', 2] };
export const ACTIONS = { keep: 'Keep', enhance: 'Enhance', redistribute: 'Redistribute', replace: 'Replace', get: 'Get' };

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);
export const slotOf = key => key.split('.').at(-1);
export const setsFor = slot => Object.keys(SETS).filter(s => slot !== 'scales' || !['vigor', 'magic'].includes(s));

const artSet = (slot, set) => (setsFor(slot).includes(set) ? set : 'protection');
export const cardArt = (slot, set) => `<img src="img/card/${slot}-${artSet(slot, set)}.webp" class="${artSet(slot, set)}" alt="" decoding="sync">`;
export const cardThumb = (slot, set) => `<img src="img/card/${slot}-${artSet(slot, set)}.webp" alt="" decoding="sync">`;
export const skillIcon = id => `<img src="img/skill/${esc(id)}.webp" alt="" decoding="sync">`;
export const cardName = (slot, set) => (SETS[set] ? `${SLOT_NAMES[slot]} of ${SETS[set].card}` : SLOT_NAMES[slot]);

export const options = (list, sel) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(sel ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('');

export function clampInt(x, lo, hi) {
  const n = Math.round(Number(x));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
