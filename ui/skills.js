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
    <label class="tick"><input type="checkbox" id="solo"${save.solo ? ' checked' : ''}><span>I only use ${LOADOUT_NAMES[l]}</span></label>
    ${save.solo ? '' : `<label class="tick"><input type="checkbox" id="together"${save.planTogether ? ' checked' : ''}><span>Make Chalice and Parchment work for PvE and PvP at once</span></label>`}
    <label class="tick"><input type="checkbox" id="only"${ui.only ? ' checked' : ''}><span>Hide skills that are Off</span></label>
    ${group('Active skills', 'Ring is the total from both rings. After plan is the level you are sure to get. Up to is with the suggested lines and spare levels. The marks on the bar are 16 and 20.', 'active')}
    ${group('Passive skills', 'With no target number, being on one card is enough. Must also puts it on the Chalice, up to 4 skills.', 'passive')}`;
}

const MODES = [['', 'PvE and PvP'], ['pve', 'PvE only'], ['pvp', 'PvP only']];
const spin = '<span class="spin" aria-hidden="true"></span>';

function formHTML(app) {
  const { shown, viewing, busy } = app.share;
  const go = text => `<button class="btn go" type="submit"${busy ? ' disabled' : ''}>${busy ? spin : ''}${text}</button><button class="link" type="button" data-act="form" data-v="">Cancel</button>`;
  const secret = (id, label, note) => `<label class="f">${label}<input class="text" id="${id}" type="text" maxlength="60" autocomplete="off" autocapitalize="off" spellcheck="false"${note ? ` placeholder="${note}"` : ''}></label>`;
  if (shown === 'unlock') {
    return `<form id="f-unlock"><h3>Edit ${esc(viewing ?? '')}</h3><p class="mute small">Enter its secret. This browser remembers it until you lock the build again.</p>
      <div class="fields"><label class="f">Secret<input class="text" id="u-secret" type="password" maxlength="60" autocomplete="off"></label></div><div class="row">${go('Unlock')}</div></form>`;
  }
  if (shown === 'create') {
    const copy = app.share.viewing === null && app.share.draft;
    const from = [['', 'Nothing, start empty'], ['screen', `${viewing ?? 'Draft'}, as on screen`],
      ...app.share.names.filter(n => n.name !== viewing).map(n => [`name:${n.name}`, n.name]), ...(viewing !== null && app.share.draft ? [['draft', 'Draft']] : [])];
    return `<form id="f-create"><h3>New build</h3><p class="mute small">Everyone can look at it. Only people who know the secret can change it. A lost secret cannot be recovered.</p>
      <div class="fields"><label class="f">Name<input class="text" id="c-name" maxlength="24" autocomplete="off"></label>${secret('c-secret', 'Secret', '6 characters or more')}
      <label class="f">Builds you use<select id="c-solo">${options(MODES, '')}</select></label>
      <label class="f">Copy from<select id="c-from">${options(from, copy ? 'screen' : '')}</select></label></div><div class="row">${go('Create build')}</div></form>`;
  }
  if (shown === 'settings') {
    return `<form id="f-settings"><h3>${esc(viewing ?? '')} settings</h3><p class="mute small">Leave a field empty to keep what it has now. A new secret locks out everyone who has the old one.</p>
      <div class="fields"><label class="f">New name<input class="text" id="s-name" maxlength="24" autocomplete="off" placeholder="${esc(viewing ?? '')}"></label>${secret('s-secret', 'New secret', '6 characters or more')}</div>
      <div class="row">${go('Save settings')}<button class="link" type="button" data-act="remove">Delete this build</button></div></form>`;
  }
  return '';
}

export function shareHTML(app) {
  const { names, viewing, draft, msg, form, state } = app.share;
  const open = canEdit(app);
  const opts = names.map(n => `<option value="${esc(n.name)}"${viewing === n.name ? ' selected' : ''}>${esc(n.name)}</option>`).join('')
    + (draft || viewing === null ? `<option value=""${viewing === null ? ' selected' : ''}>Draft, only in this browser</option>` : '');
  const link = (act, text, v = '') => `<button class="link" data-act="${act}" data-v="${v}" id="a-${act}${v}"${act === 'form' ? ` aria-expanded="${form === v}"` : ''}>${text}</button>`;
  const right = viewing === null ? '<span class="small mute">Saved in this browser only.</span>'
    : open ? `<span class="small state ${state}" role="status">${{ saving: 'Saving', saved: 'Saved', failed: 'Not saved yet' }[state] ?? 'Changes save by themselves.'}</span>${link('link', 'Copy link')}${link('form', 'Settings', 'settings')}${link('lock', 'Lock')}`
      : `<span class="small mute">View only. Changes you try are not saved.</span>${link('link', 'Copy link')}<button class="btn" data-act="form" data-v="unlock" id="a-unlock" aria-expanded="${form === 'unlock'}">Edit this build</button>`;
  return `<label class="who"><span>Builds</span><select id="who">${opts}</select></label><div class="row">${right}<button class="btn go" data-act="form" data-v="create" id="a-create" aria-expanded="${form === 'create'}">New build</button></div>
    <div class="drop${form ? ' on' : ''}"${form ? '' : ' inert'}><div>${formHTML(app)}</div></div>${msg ? `<p class="small${msg.bad ? ' bad' : ''}" role="status">${esc(msg.text)}</p>` : ''}`;
}
export const canEdit = app => app.share.viewing === null || app.share.viewing in app.share.secrets;
