// One table for base levels, ring levels, targets and priority.
import { esc, SETS, TIERS, LOADOUT_NAMES, skillIcon, options } from './common.js';
import { loadoutLevels } from '../engine/score.js';

const stepper = (id, value, label, { placeholder = '', max = 40 } = {}) => `<div class="step"><button data-act="step" data-for="${id}" data-d="-1" tabindex="-1" aria-label="Lower ${label}">−</button><input id="${id}" type="number" inputmode="numeric" min="0" max="${max}" value="${esc(value ?? '')}" placeholder="${placeholder}" aria-label="${label}"><button data-act="step" data-for="${id}" data-d="1" tabindex="-1" aria-label="Raise ${label}">+</button></div>`;
const cell = (cls, cap, html) => `<div class="cell ${cls}"><span class="cap">${cap}</span>${html}</div>`;

// 16 and 20 are marked, since a skill gains extra Combat Power there.
const pct = n => Math.min(1, n / 24).toFixed(3);
const levels = (now, after) => `<span class="lv" aria-hidden="true"><i class="up" style="transform:scaleX(${pct(after?.best ?? now)})"></i><i class="to" style="transform:scaleX(${pct(after?.total ?? now)})"></i><u class="${(after?.total ?? now) >= 16 ? 'hit' : ''}" style="left:66.67%"></u><u class="${(after?.total ?? now) >= 20 ? 'hit' : ''}" style="left:83.33%"></u></span>`;

function row(app, sk, lv, preset) {
  const id = sk.id;
  const cfg = preset.skills[id] ?? { target: null, tier: 'none' };
  const off = cfg.tier === 'none';
  const passive = sk.type === 'passive';
  const after = app.plan?.levels?.[app.ui.loadout]?.[id];
  const ok = after?.met;
  const idle = !passive && cfg.target == null;
  const pinned = app.save.pins.includes(id);
  const name = esc(sk.name);
  return `<div class="tr${off ? ' off' : ''}">
    <div class="nm">${skillIcon(id)}<span>${name}</span></div>
    ${cell('hide', 'Base', stepper(`base-${id}`, lv.base[id], `${name} base level`))}
    ${passive ? cell('hide', 'Ring', '<span class="mute small">none</span>') : cell('hide', 'Ring', stepper(`ring-${id}`, lv.ring[id], `${name} ring levels`, { max: 12 }))}
    ${cell('c-cards', 'Cards now', lv.card[id] ? `+${lv.card[id]}` : '<span class="mute">0</span>')}
    ${cell('hide', 'Target', stepper(`target-${id}`, cfg.target, `${name} target level`, { placeholder: passive ? 'any' : 'none' }))}
    ${cell('c-prio', 'Priority', `<div class="prio" role="group" aria-label="${name} priority">${TIERS.map(([v, t]) => `<button data-act="tier" data-skill="${id}" data-v="${v}" id="tier-${id}-${v}" aria-pressed="${cfg.tier === v}">${t}</button>`).join('')}</div>`)}
    ${cell('c-pin hide', 'Chalice', `<label class="tick"><input type="checkbox" id="pin-${id}"${pinned ? ' checked' : ''}${!pinned && app.save.pins.length > 3 ? ' disabled' : ''}><span class="word">On Chalice</span></label>`)}
    ${cell('now c-now', 'After plan', `<b>${lv.total[id]}</b>${after && after.total !== lv.total[id] ? ` → <b class="${ok === false ? 'no' : ok ? 'ok' : ''}">${after.total}</b>` : ok === false && !off ? ' <span class="no">short</span>' : ok && !off && !idle ? ' <span class="ok">met</span>' : ''}${levels(lv.total[id], after)}${after?.best > after?.total ? `<br><span class="mute small">up to ${after.best}</span>` : ''}`)}
  </div>`;
}

export function skillsHTML(app) {
  const { save, ui, cls } = app;
  const l = ui.loadout;
  const preset = app.preset();
  const lv = loadoutLevels(save.character, l, cls);
  const list = save.presets.filter(p => p.loadout === l);
  const setOpts = [['', 'Any set'], ...Object.entries(SETS).map(([k, s]) => [k, `${s.name} (${s.card})`])];
  const bonus = (set, n) => (SETS[set] ? `${n} cards: ${SETS[set][n === 2 ? 'two' : 'four']}` : 'No set bonus wanted, so any set will do.');
  const th = `<div class="tr th"><span>Skill</span><span>Base</span><span>Ring</span><span>Cards now</span><span>Target</span><span>Priority</span><span>On Chalice</span><span>After plan</span></div>`;
  const group = (title, note, type) => `<div class="grp"><h3>${title}</h3><p class="mute small" style="margin-top:8px">${note}</p><div class="tbl">${th}${cls.skills.filter(s => s.type === type && (!ui.only || (preset.skills[s.id]?.tier ?? 'none') !== 'none')).map(s => row(app, s, lv, preset)).join('')}</div></div>`;
  const uncertain = save.character.uncertain ?? [];
  return `<h2>Skills you want in ${LOADOUT_NAMES[l]}</h2>
    <p class="mute" style="margin-top:12px;max-width:70ch">Must comes first. Want goes in if it fits. Extra only fills free lines on cards you are getting anyway. Lines still free go to skills that can reach 16 or 20, where they give extra Combat Power.</p>
    ${uncertain.length ? `<p class="bad" style="margin-top:12px">One imported card could not be read, so these base levels may be off: ${esc(uncertain.map(s => app.name(s)).join(', '))}. Enter that card above, then <button class="link" data-act="recompute">recalculate base levels</button>.</p>` : ''}
    <div class="setup">
      <div><label class="f">Preset<select id="preset">${options(list.map(p => [p.id, p.name]), preset.id)}</select></label>
        <div class="row" style="gap:0 24px"><button class="link" data-act="preset-copy">Duplicate</button><button class="link" data-act="preset-name">Rename</button>${list.length > 1 ? '<button class="link" data-act="preset-del">Delete</button>' : ''}</div>
        ${ui.renaming ? `<input class="text" id="preset-name" value="${esc(preset.name)}" aria-label="Preset name" maxlength="60">` : ''}</div>
      <div><label class="f">Set for Chalice and Parchment<select id="set-two">${options(setOpts, preset.sets.two)}</select></label><p class="mute small">${esc(bonus(preset.sets.two, 2))}</p></div>
      <div><label class="f">Set for the other 4 cards<select id="set-four">${options(setOpts, preset.sets.four)}</select></label><p class="mute small">${esc(bonus(preset.sets.four, 4))}</p></div>
    </div>
    <label class="tick"><input type="checkbox" id="together"${save.planTogether ? ' checked' : ''}><span>Make Chalice and Parchment work for PvE and PvP at once</span></label>
    <label class="tick"><input type="checkbox" id="only"${ui.only ? ' checked' : ''}><span>Hide skills that are Off</span></label>
    ${group('Active skills', 'Ring is the total from both rings. After plan is the level you are sure to get. Up to is with the suggested lines and spare levels. The marks on the bar are 16 and 20.', 'active')}
    ${group('Passive skills', 'With no target number, being on one card is enough. Must also puts it on the Chalice, up to 4 skills.', 'passive')}`;
}

export function shareHTML(app) {
  const { names, viewing, mine, msg, busy } = app.share;
  const list = names.filter(n => n.name.toLowerCase() !== mine?.name.toLowerCase());
  const opts = `<option value=""${viewing ? '' : ' selected'}>${mine ? `My build (${esc(mine.name)})` : 'My build'}</option>${list.map(n => `<option value="${esc(n.name)}"${viewing === n.name ? ' selected' : ''}>${esc(n.name)}</option>`).join('')}`;
  const right = viewing
    ? `<span class="small">You are looking at ${esc(viewing)}'s build. Changes here are not saved.</span><button class="btn go" data-act="view-mine">Back to mine</button><button class="link" data-act="take">Copy it over mine</button>`
    : mine ? `<span class="small mute">Shared as ${esc(mine.name)}. Your changes update it by themselves.</span><button class="link" data-act="unshare">Stop sharing</button>`
      : `<input class="text" id="share-name" maxlength="24" placeholder="Your name in the game" aria-label="Your name" value=""><button class="btn go" data-act="share"${busy ? ' disabled' : ''}>Share my build</button>`;
  return `<label class="who"><span>Builds</span><select id="who">${opts}</select></label><div class="row">${right}</div>${msg ? `<p class="small${msg.bad ? ' bad' : ''}" role="status">${esc(msg.text)}</p>` : ''}`;
}
