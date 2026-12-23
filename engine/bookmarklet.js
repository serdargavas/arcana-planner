// collectExport tek başına çalışır: bookmarklet içine metin olarak gömülür, dışarıdan hiçbir şeye dayanmaz.
export async function collectExport(env) {
  const m = env.location.pathname.match(/\/characters\/(\d+)\/([^/?#]+)/);
  if (!m) throw new Error('Open your character page on aion2.plaync.com first.');
  const serverId = m[1];
  const characterId = decodeURIComponent(m[2]);
  const region = new URLSearchParams(env.location.search).get('region') || 'eu';
  const qs = extra => new URLSearchParams({ lang: 'en-US', region, characterId, serverId, ...extra }).toString();
  const get = async path => {
    const res = await env.fetch(path, { credentials: 'include' });
    try {
      return await res.json();
    } catch {
      return { status: res.status, code: 'invalid-json' };
    }
  };
  const info = await get(`/api/character/info?${qs({})}`);
  const equipment = await get(`/api/character/equipment?${qs({})}`);
  const items = {};
  for (const e of equipment?.equipment?.equipmentList ?? []) {
    if (!/^(Arcana\d|Ring\d)$/.test(e.slotPosName ?? '')) continue;
    items[e.slotPos] = await get(`/api/character/equipment/item?${qs({ id: e.id, enchantLevel: e.enchantLevel, slotPos: e.slotPos })}`);
  }
  return {
    source: 'aion2-arcana-export',
    version: 1,
    capturedAt: new Date().toLocaleDateString('sv'),
    character: { region, serverId: Number(serverId), className: info?.profile?.className ?? null },
    equipment,
    items,
  };
}

export function bookmarkletSource() {
  return `(async()=>{try{const out=await (${collectExport.toString()})(window);const text=JSON.stringify(out);`
    + `try{await navigator.clipboard.writeText(text);alert('AION2 data copied. Paste it into Character > Import in the planner.');}`
    + `catch(e){prompt('Could not write to the clipboard. Copy this text:',text);}}`
    + `catch(e){alert('Export error: '+e.message);}})()`;
}

export function bookmarkletHref() {
  return `javascript:${encodeURIComponent(bookmarkletSource())}`;
}
