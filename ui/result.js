// The spread of six cards, the list of changes and the selected card.
import { esc, fmtNum, fmtKinah, fmtPct, SLOT_NAMES, SETS, GRADES, ACTIONS, LOADOUT_NAMES, slotOf, setsFor, cardArt, cardThumb, skillIcon, cardName, options } from './common.js';
import { cardAt, slotKeysFor } from '../engine/score.js';
import { poolFor } from '../engine/classdata.js';
import { presetById } from '../engine/store.js';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
// A plan made for a card that has since been edited is not shown for that card.
export const planCard = (app, key) => {
  const c = app.plan?.cards?.find(x => x.key === key);
  return c && JSON.stringify(cardAt(app.save.character, key)) === JSON.stringify(cardAt(app.planned.character, key)) ? c : null;
};
const isNew = c => c?.action === 'replace' || c?.action === 'get';

function look(app, key) {
  const c = planCard(app, key);
  const cur = cardAt(app.save.character, key);
  const preset = app.preset();
  const set = isNew(c) ? c.set : cur?.set ?? c?.set ?? (key.includes('.') ? preset.sets.four : preset.sets.two);
  return { c, cur, set, slot: slotOf(key) };
}

// Must actives stay put. Everything else on a planned card can be changed by hand.
const isMust = (app, s) => app.preset().skills[s]?.tier === 'must';
const locked = (app, s) => isMust(app, s) && app.cls.byId.get(s)?.type === 'active';

// Chalice and Parchment are worn in both builds: what the build you are not looking at needs there.
const otherBuild = app => (app.ui.loadout === 'pve' ? 'pvp' : 'pve');
function otherMust(app, key, s) {
  if (key.includes('.') || app.save.solo) return null;
  const l = otherBuild(app);
  const cfg = presetById(app.save, app.save.active[l])?.skills[s];
  if (cfg?.tier !== 'must') return null;
  const total = app.save.planTogether ? app.plan?.levels?.[l]?.[s]?.total : null;
  const name = LOADOUT_NAMES[l];
  return { name, text: `Must in ${name}${cfg.target == null ? '' : total == null ? `, target ${cfg.target}` : `, ${total} of ${cfg.target}`}` };
}
const badge = o => (o ? `<span class="ob">${o.name}</span>` : '');

function icon(app, key, id, lv) {
  const o = otherMust(app, key, id);
  return `<span class="ic${isMust(app, id) ? ' must' : o ? ' other' : ' free'}" title="${esc(app.name(id))}${o ? `, ${o.text}` : ''}">${skillIcon(id)}${badge(o)}${lv ? `<i>${lv}</i>` : ''}</span>`;
}

// Needed skills first, then the suggested ones.
const lineup = c => Object.keys(c.split).sort((a, b) => (b in c.r) - (a in c.r) || c.split[b] - c.split[a]);

function faceIcons(app, key) {
  const { c, cur } = look(app, key);
  const list = c && c.action !== 'keep' ? lineup(c).map(s => [s, c.split[s]]) : (cur?.effects ?? []).map(e => [e.skill, e.lv]);
  const out = list.slice(0, 4).map(([s, lv]) => icon(app, key, s, lv));
  while (out.length < 4) out.push('<span class="ic"></span>');
  return out.join('');
}

function headline(app) {
  const { plan } = app;
  if (!plan) return ['Working out your cards', ''];
  if (plan.error) return ['The plan could not be calculated', plan.error];
  const mine = plan.cards.filter(c => app.keys().includes(c.key));
  const n = mine.filter(c => c.action !== 'keep').length;
  const kept = mine.length - n;
  const title = !mine.length ? 'No plan for this build' : n === 0 ? 'Your six cards already do it' : `Change ${n} of your 6 cards`;
  const gets = mine.filter(c => c.action === 'get').length;
  const missed = plan.missed.filter(m => m.loadout === app.ui.loadout);
  const sub = missed.length
    ? `Out of reach: ${missed.map(m => (m.target == null ? `${app.name(m.skill)} on a card` : `${app.name(m.skill)} (${m.total} of ${m.target})`)).join(', ')}. The cards have no room left, so lower another target, add ring levels or free a line on the Chalice.`
    : n === 0 ? 'Every target is met with what you wear now.'
      : gets === 6 ? 'Every target fits. Add the cards you own below and the plan will build around them.'
        : `Every target fits${kept ? `, and ${plural(kept, 'card')} can stay as ${kept === 1 ? 'it is' : 'they are'}` : ''}.`;
  return [title, sub, missed.length > 0];
}

export function spreadHTML(app) {
  const [title, sub, warn] = headline(app);
  const t = app.plan?.totals;
  const sel = look(app, app.ui.sel);
  const cards = slotKeysFor(app.ui.loadout).map(key => {
    const { c, set, slot } = look(app, key);
    return `<button class="card" id="k-${key.replace('.', '-')}" data-act="select" data-key="${key}" aria-pressed="${app.ui.sel === key}">
      <span class="edge"></span>${cardArt(slot, set)}<span class="shine"></span>${c ? `<span class="tag ${c.action}">${ACTIONS[c.action]}</span>` : ''}
      <span class="face"><b>${SLOT_NAMES[slot]}</b><small>${esc(SETS[set]?.card ?? 'Any set')}</small><span class="icons">${faceIcons(app, key)}</span></span></button>`;
  }).join('');
  const fig = (n, label) => `<div><b>${n}</b><span>${label}</span></div>`;
  const both = app.save.planTogether ? ' for both' : '';
  return `<img class="glow" src="img/card/${sel.slot}-${setsFor(sel.slot).includes(sel.set) ? sel.set : 'protection'}.webp" alt="">
    <div class="wrap">
      ${app.save.character.sample ? '<p class="sample">These are sample cards and levels. <button class="link" data-act="goto" data-v="import">Import my character</button><button class="link" data-act="clear">Start with no cards</button></p>' : ''}
      <div class="head"><div><h2 aria-live="polite"><span class="gleam">${esc(title)}</span></h2>${sub ? `<p class="sub ${warn ? 'bad' : 'mute'}">${esc(sub)}</p>` : ''}</div>
      ${t && (t.crystal || t.kinah || t.claims) ? `<div class="cost">${fig(fmtNum(t.crystal), `crystals${both}`)}${fig(fmtKinah(t.kinah), 'kinah')}${fig(fmtNum(t.claims), 'Temple claims')}</div>` : app.plan ? '' : '<div class="cost"><span class="sk" style="width:220px"></span></div>'}</div>
      <div class="spread">${cards}</div>
    </div>`;
}

const names = (app, list) => list.map(s => app.name(s)).join(', ');
const levelText = (app, c) => c.req.filter(s => c.r[s] > 1).map(s => `${app.name(s)} +${c.r[s]}`).join(', ');

function summary(app, c) {
  if (c.action === 'enhance') return `Take it to +5${c.rolls >= 0.05 ? `, then redistribute about ${fmtNum(Math.max(1, c.rolls))} times` : ''}${levelText(app, c) ? ` for ${levelText(app, c)}` : ''}.`;
  if (c.action === 'redistribute') return `About ${plural(Math.max(1, Math.round(c.rolls)), 'roll')} for ${levelText(app, c)}.`;
  const how = c.acq.kind === 'drop' ? 'Farm in Temple' : `Transmute with ${plural(c.acq.filters, 'filter')}`;
  return `${how}: ${c.req.length ? names(app, c.req) : 'any skills'}.${lineup(c).some(s => !(s in c.r)) ? ` Ideally ${c.req.length ? "also " : ""}${names(app, lineup(c).filter(s => !(s in c.r)))}.` : ''}`;
}

export function stepsHTML(app) {
  const order = { drop: 0, transmute: 1 };
  const list = (app.plan?.cards ?? []).filter(c => c.action !== 'keep' && planCard(app, c.key))
    .sort((a, b) => (order[a.acq?.kind] ?? 2) - (order[b.acq?.kind] ?? 2));
  const together = app.save.planTogether;
  const item = c => {
    const { set, slot } = look(app, c.key);
    const where = together && c.key.includes('.') ? ` <span class="mute">${LOADOUT_NAMES[c.key.split('.')[0]]}</span>` : '';
    return `<li><button data-act="select" data-key="${c.key}" aria-pressed="${app.ui.sel === c.key}">${cardThumb(slot, set)}<span><b>${ACTIONS[c.action]} ${esc(isNew(c) ? cardName(slot, set) : SLOT_NAMES[slot])}</b>${where}<br><span class="mute">${esc(summary(app, c))}</span></span></button></li>`;
  };
  return `<h2>What to change</h2>${list.length ? `<ol class="steps">${list.map(item).join('')}</ol>`
    : app.plan ? `<p class="mute" style="margin-top:12px">${app.plan.error ? 'No plan to follow.' : 'Nothing. Keep all six cards.'}</p>` : `<div class="lines" style="margin-top:16px" role="status" aria-label="Calculating">${'<span class="sk tall"></span>'.repeat(3)}</div>`}
    ${app.plan?.truncated ? '<p class="mute small" style="margin-top:12px">The search stopped at its time limit, so a cheaper split may exist.</p>' : ''}`;
}

function whyReplace(app, c, cur) {
  if (!cur.effects.length) return 'This card has no skills entered.';
  if (c.set && cur.set !== c.set) return `It is a ${SETS[cur.set]?.card ?? cur.set} card and the build uses ${SETS[c.set].card} here.`;
  const miss = c.req.filter(s => !cur.effects.some(e => e.skill === s));
  if (miss.length) return `It has no ${names(app, miss)}.`;
  return 'It is very unlikely to reach these levels.';
}

function planSide(app, key) {
  const { c, cur, slot } = look(app, key);
  if (!c && app.plan?.error) return '<h3>Plan</h3><p class="mute">There is no plan for this card.</p>';
  if (!c) return `<h3>Plan</h3><div class="lines" role="status" aria-label="Calculating">${'<span class="sk"></span>'.repeat(4)}</div>`;
  const rules = app.save.rules;
  const picks = app.save.picks[key] ?? {};
  const edited = Object.keys(picks).length > 0 || (app.save.bans[key] ?? []).length > 0;
  const cap = rules.effectCap;
  const row = (s, lv, note) => {
    const o = otherMust(app, key, s);
    const inner = `${skillIcon(s)}<span>${esc(app.name(s))}${o ? `<br><span class="small ot">${o.text}</span>` : ''}${note ? `<br><span class="mute small">${note}</span>` : ''}</span><span class="want">${lv}</span>`;
    if (locked(app, s)) return `<div class="line pl must">${inner}</div>`;
    const open = app.ui.editLine === s;
    return `<div class="pl free${o ? ' other' : ''}${open ? ' open' : ''}"><button class="line" data-act="line" data-v="${esc(s)}" id="line-${esc(s)}" aria-expanded="${open}">${inner}</button>${open ? lineEditor(s) : ''}</div>`;
  };
  const lineEditor = s => {
    const others = Object.entries(picks).filter(([x]) => x !== s);
    const room = 9 - others.reduce((a, [, v]) => a + Math.max(1, v), 0) - (3 - others.length);
    const now = picks[s] || 0;
    const levels = Array.from({ length: cap }, (_, i) => `<button data-act="pick-lv" data-skill="${esc(s)}" data-v="${i + 1}" id="pk-${esc(s)}-${i + 1}" class="${i < now ? 'on' : ''}" aria-pressed="${now === i + 1}" aria-label="At least level ${i + 1}"${i + 1 > room ? ' disabled' : ''}>${i + 1}</button>`).join('');
    const pool = poolFor(app.cls, slot).filter(x => !(x in c.split));
    const group = (title, type) => { const list = pool.filter(x => app.cls.byId.get(x).type === type); return list.length ? `<p class="small mute">${title}</p><div class="pool">${list.map(x => `<button data-act="swap" data-from="${esc(s)}" data-v="${esc(x)}" id="sw-${esc(x)}">${skillIcon(x)}<span>${esc(app.name(x))}${badge(otherMust(app, key, x))}</span></button>`).join('')}</div>` : ''; };
    return `<div class="swap"><div class="row"><span class="small mute">Level at least</span><span class="pips"><button data-act="pick-lv" data-skill="${esc(s)}" data-v="0" id="pk-${esc(s)}-0" class="any${s in picks && !now ? ' on' : ''}" aria-pressed="${!now}">Any</button>${levels}</span></div>
      ${isNew(c) || !pool.length ? '' : '<p class="small mute">Swapping a skill means getting a new card.</p>'}${group('Swap for a passive', 'passive')}${group('Swap for an active', 'active')}</div>`;
  };
  const have = s => cur?.effects.find(e => e.skill === s)?.lv ?? 0;
  const loadout = key.includes('.') ? key.split('.')[0] : app.ui.loadout;
  const note = s => {
    const lv = c.split[s];
    const need = c.r[s];
    const end = app.plan.levels[loadout]?.[s]?.best ?? 0;
    const mark = [20, 16].find(m => end >= m && end - lv < m);
    const out = [];
    if (app.save.pins.includes(s) && slot === 'chalice') out.push('kept on the Chalice');
    if (s in picks) out.push('your pick');
    else if (need == null) out.push(isNew(c) ? 'suggested' : c.action === 'keep' ? '' : 'spare levels');
    else if (need > 1 && lv > need) out.push(`needs at least +${need}`);
    if (mark && c.action !== 'keep') out.push(`takes it to ${end}${mark === end ? '' : `, past ${mark}`}`);
    return out.filter(Boolean).join(', ');
  };
  const lines = lineup(c).map(s => row(s, isNew(c) || have(s) === c.split[s] ? `+${c.split[s]}` : `+${have(s)} → +${c.split[s]}`, note(s)));
  const spare = isNew(c) ? lineup(c).filter(s => !(s in c.r)) : [];
  const steps = [];
  if (c.action === 'replace') steps.push(esc(whyReplace(app, c, cur)));
  if (c.action === 'replace') {
    const lost = cur.effects.filter(e => otherMust(app, key, e.skill) && !(e.skill in c.split));
    if (lost.length) steps.push(`<span class="ot">${LOADOUT_NAMES[otherBuild(app)]} loses ${esc(lost.map(e => `${app.name(e.skill)} +${e.lv}`).join(', '))} with this swap.</span>`);
  }
  if (isNew(c)) {
    const a = c.acq;
    const card = `a Unique ${cardName(slot, c.set)}`;
    if (a.kind === 'drop') {
      steps.push(`Farm ${esc(card)}${c.req.length ? ` with ${esc(names(app, c.req))}` : ''} in Temple: about ${plural(Math.round(a.claims), 'claim')}, ${fmtNum(a.claims * rules.temple.energyPerClaim)} Odyle.${a.alt ? ` Or transmute it for about ${fmtNum(a.alt.crystal)} crystals.` : ''}`);
    } else {
      steps.push(`Transmute ${esc(card)} with ${plural(a.filters, 'filter')} (${esc(names(app, a.fixed))}): ${fmtNum(a.crystal)} crystals and ${fmtKinah(a.kinah)} kinah${a.attempts > 1.01 ? `, over ${fmtNum(a.attempts, 1)} tries on average` : ''}.`);
    }
    if (spare.length && a.kind === 'transmute') {
      const full = rules.transmute[3];
      steps.push(`${esc(names(app, spare))} will be random unless you filter ${spare.length > 1 ? 'them' : 'it'} too. All 4 filters cost ${fmtNum(full.crystal)} crystals and ${fmtKinah(full.kinah)} kinah.`);
    } else if (spare.length) steps.push(`${c.req.length ? 'For the other lines, pick' : 'Any skills will do. Best is'} a card with ${esc(names(app, spare))} if you see one.`);
    steps.push('Enhance it to +5, for 9 levels in all.');
  }
  if (c.action === 'enhance') steps.push(`Enhance it from +${cur.plus} to +${GRADES[cur.grade][1]}. That alone is enough ${fmtPct(c.p0, 0)} of the time.${c.risky ? ' This grade cannot be redistributed, so replace it if it misses.' : ''}`);
  if (c.rolls >= 0.05) steps.push(`Redistribute until the needed levels are met: ${fmtPct(c.p)} per roll, about ${plural(Math.max(1, Math.round(c.rolls)), 'roll')}, ${fmtNum(c.rolls * rules.redist.crystal)} crystals.`);
  const text = c.action === 'keep' ? (c.req.length ? 'It already gives what the build needs here.' : 'The build needs nothing more from this slot.') : '';
  return `<h3>${ACTIONS[c.action]}</h3>${text ? `<p class="mute" style="margin-bottom:12px">${text}</p>` : ''}<div class="lines">${lines.join('')}</div>
    <p class="small mute" style="margin-top:14px">Press a line with an arrow to change it. Must actives are fixed.</p>
    ${c.action !== 'keep' && (isNew(c) || cur.grade === 'unique') ? `<button class="btn go" data-act="done" id="done" style="margin-top:20px">${isNew(c) ? 'I have this card now' : 'Done, update my card'}</button>` : ''}
    ${edited ? '<button class="link" data-act="unpick">Undo my changes to this card</button>' : ''}
    ${steps.length ? `<ol class="do">${steps.map(s => `<li>${s}</li>`).join('')}</ol>` : ''}`;
}

function editor(app, key) {
  const cur = cardAt(app.save.character, key);
  const slot = slotOf(key);
  if (!cur) return `<h3>Your card</h3><p class="mute" style="margin-bottom:12px">Nothing entered for this slot.</p><button class="btn go" data-act="card-add" id="card-add">Add my ${SLOT_NAMES[slot]}</button>`;
  const cap = app.save.rules.effectCap;
  const pool = poolFor(app.cls, slot).filter(s => !cur.effects.some(e => e.skill === s));
  const maxPlus = GRADES[cur.grade]?.[1] ?? 5;
  const sum = cur.effects.reduce((a, e) => a + e.lv, 0);
  const total = 4 + cur.plus;
  const pips = e => Array.from({ length: Math.max(cap, e.lv) }, (_, i) => `<button data-act="lv" data-skill="${esc(e.skill)}" data-v="${i + 1}" id="lv-${esc(e.skill)}-${i + 1}" class="${i < e.lv ? 'on' : ''}" aria-label="${esc(app.name(e.skill))} level ${i + 1}">${i + 1}</button>`).join('');
  return `<h3>Your card</h3><div class="edit">
    <div class="sets" role="group" aria-label="Set">${setsFor(slot).map(s => `<button data-act="set" data-v="${s}" id="set-${s}" aria-pressed="${cur.set === s}" title="${esc(SETS[s].name)}">${cardThumb(slot, s)}<span>${SETS[s].short}</span></button>`).join('')}</div>
    <div class="row" style="flex-wrap:nowrap"><label class="f" style="flex:1">Grade<select id="card-grade">${options(Object.entries(GRADES).map(([k, v]) => [k, v[0]]), cur.grade)}</select></label>
      <label class="f" style="flex:1">Enhanced<select id="card-plus">${options(Array.from({ length: maxPlus + 1 }, (_, i) => [i, `+${i}`]), cur.plus)}</select></label></div>
    ${cur.effects.length ? `<div class="lines">${cur.effects.map(e => `<div class="line">${skillIcon(e.skill)}<span>${esc(app.name(e.skill))}${badge(otherMust(app, key, e.skill))}</span><span class="pips">${pips(e)}<button class="x" data-act="skill" data-v="${esc(e.skill)}" id="rm-${esc(e.skill)}" aria-label="Take off ${esc(app.name(e.skill))}">×</button></span></div>`).join('')}</div>` : ''}
    ${cur.grade === 'unique' && sum !== total ? `<p class="small mute">Levels add up to ${sum}. A Unique +${cur.plus} has ${total}.</p>` : ''}
    ${cur.effects.length < 4 ? `<div><p class="small mute">Add its skills (${cur.effects.length} of 4)</p>
      <div class="pool">${pool.map(s => `<button data-act="skill" data-v="${esc(s)}" id="sk-${esc(s)}">${skillIcon(s)}<span>${esc(app.name(s))}${badge(otherMust(app, key, s))}</span></button>`).join('')}</div></div>` : ''}
    <button class="link" data-act="card-del" style="justify-self:start">Remove this card</button></div>`;
}

export function cardHTML(app) {
  const key = app.ui.sel;
  const slot = slotOf(key);
  const { set } = look(app, key);
  const other = LOADOUT_NAMES[otherBuild(app)];
  return `<div class="panel"><div class="cardhead"><div><h2>${esc(cardName(slot, set))}</h2>
      <p class="mute small" style="margin-top:8px">${app.save.solo ? `Worn in your ${LOADOUT_NAMES[app.ui.loadout]} build.` : key.includes('.') ? `Only used in ${LOADOUT_NAMES[app.ui.loadout]}` : `The same card is used in ${other}. <span class="ot">Blue</span> marks its Must skills.${app.save.planTogether ? ' The plan covers both builds.' : ` This plan does not cover them. <button class="link" data-act="both">Plan for both builds</button>`}`}</p></div></div>
    <div class="cols"><div>${planSide(app, key)}</div><div>${editor(app, key)}</div></div></div>`;
}

// Follows you down the page once the cards are out of sight.
export function barHTML(app) {
  const [title] = headline(app);
  return `<div class="wrap"><b>${esc(title)}</b><div class="minis">${slotKeysFor(app.ui.loadout).map(key => {
    const { c, set, slot } = look(app, key);
    return `<button class="mini ${c?.action ?? ''}" data-act="jump" data-key="${key}" id="m-${key.replace('.', '-')}" aria-label="${SLOT_NAMES[slot]}${c ? `, ${ACTIONS[c.action]}` : ''}">${cardThumb(slot, set)}</button>`;
  }).join('')}</div></div>`;
}
