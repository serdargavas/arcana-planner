export function indexClass(raw) {
  return {
    ...raw,
    byId: new Map(raw.skills.map(s => [s.id, s])),
    byGameId: new Map(raw.skills.map(s => [s.gameId, s])),
    byName: new Map(raw.skills.map(s => [s.name.toLowerCase(), s])),
    actives: raw.skills.filter(s => s.type === 'active').map(s => s.id),
    passives: raw.skills.filter(s => s.type === 'passive').map(s => s.id),
  };
}

export function poolFor(cls, slot) {
  return cls.pools[slot] ?? [];
}

export function slotsFor(cls, skillId) {
  return Object.keys(cls.pools).filter(slot => cls.pools[slot].includes(skillId));
}

export function withLearnedPools(cls, learned = {}) {
  const pools = {};
  for (const [slot, ids] of Object.entries(cls.pools)) {
    const extra = (learned?.[slot] ?? []).filter(id => cls.byId.has(id));
    pools[slot] = [...new Set([...ids, ...extra])];
  }
  return { ...cls, pools };
}
