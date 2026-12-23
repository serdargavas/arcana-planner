import { indexClass, withLearnedPools } from './engine/classdata.js';
import { loadSave, writeSave, migrate, cleanShared, defaultSave, setCard, presetById, uniquePresetId, importCode, exportCode } from './engine/store.js';
import { cardAt, slotKeysFor, setRingLevel } from './engine/score.js';
import { setPath, getPath, mergeRules, DEFAULT_RULES } from './engine/rules.js';
import { parseImport, applyImport, recomputeBase } from './engine/importer.js';
import { bookmarkletHref } from './engine/bookmarklet.js';
import { run } from './ui/runner.js';
import { clampInt, copyText, slotOf, GRADES, LOADOUT_NAMES } from './ui/common.js';
import { spreadHTML, stepsHTML, cardHTML, barHTML, planCard } from './ui/result.js';
import { skillsHTML, shareHTML } from './ui/skills.js';
import { morph } from './ui/morph.js';
import * as fx from './ui/fx.js';
import * as shared from './ui/share.js';
import { moreHTML, isInt } from './ui/more.js';

const $ = id => document.getElementById(id);
let storage = null;
try { storage = window.localStorage; storage.getItem('probe'); } catch { storage = null; }

const app = {
  raw: null, base: null, cls: null, save: null, plan: null,
  ui: { loadout: 'pve', sel: 'chalice', open: [], renaming: false, editLine: null, only: false },
  share: { names: [], viewing: null, mine: null, own: null, msg: null, busy: false },
  name: id => app.cls.byId.get(id)?.name ?? id,
  preset: () => presetById(app.save, app.save.active[app.ui.loadout]) ?? app.save.presets.find(p => p.loadout === app.ui.loadout),
  keys: () => slotKeysFor(app.ui.loadout),
};

/* drawing: only sections whose HTML changed are replaced, and focus and half-typed text survive */
const drawn = {};
let faces = null;
function draw() {
  const a = document.activeElement;
  const keep = a?.id && a.closest('main,header') ? { id: a.id, value: 'value' in a && a.matches('input,textarea') && a.type !== 'checkbox' ? a.value : null } : null;
  const parts = {
    switch: `<div class="seg" role="group" aria-label="Build">${Object.entries(LOADOUT_NAMES).map(([l, t]) => `<button id="b-${l}" data-act="loadout" data-v="${l}" aria-pressed="${app.ui.loadout === l}">${t}</button>`).join('')}</div>`,
    's-spread': spreadHTML(app), 's-steps': stepsHTML(app), 's-card': cardHTML(app), 's-skills': skillsHTML(app), 's-more': moreHTML(app), 's-bar': barHTML(app),
    ...(shared.enabled ? { 's-share': shareHTML(app) } : {}),
  };
  for (const [id, html] of Object.entries(parts)) {
    if (drawn[id] === html) continue;
    morph($(id), html);
    drawn[id] = html;
  }
  const el = keep && $(keep.id);
  if (el && el !== document.activeElement) {
    el.focus({ preventScroll: true });
    if (keep.value != null) el.value = keep.value;
  }
  $('undo').disabled = !past.length;
  effects();
}

/* motion after a redraw: only for what really changed */
function effects() {
  const cards = [...document.querySelectorAll('.card')];
  const now = { build: `${app.ui.loadout}|${app.share.viewing}`, sel: app.ui.sel, title: document.querySelector('.head h2')?.textContent, cost: document.querySelector('.cost')?.textContent, steps: $('s-steps').textContent, cards: cards.map(c => `${c.querySelector('.tag')?.textContent}|${[...c.querySelectorAll('.ic')].map(i => i.title + i.querySelector('i')?.textContent)}`) };
  fx.tint(cards.find(c => c.getAttribute('aria-pressed') === 'true')?.querySelector('img')?.className);
  const was = faces;
  faces = now;
  if (!was || was.build !== now.build) fx.deal(cards);
  else if (app.plan) cards.forEach((c, i) => { if (!now.cards[i].startsWith('undefined') && now.cards[i] !== was.shown?.[i]) fx.flip(c); });
  now.shown = now.cards.map((c, i) => (c.startsWith('undefined') ? was?.shown?.[i] ?? c : c));
  if (was && was.sel !== now.sel) fx.rise(document.querySelectorAll('#s-card .panel > *'));
  if (was && was.title !== now.title) fx.gleam(document.querySelector('.gleam'));
  if (was && was.cost !== now.cost) document.querySelectorAll('.cost b').forEach(fx.pop);
  if (was && was.steps !== now.steps) fx.rise(document.querySelectorAll('.steps li'));
}

/* planning: one run at a time, always ending on the newest input */
let running = false;
let dirty = false;
let timer = 0;
function replan() {
  dirty = true;
  clearTimeout(timer);
  timer = setTimeout(pump, 120);
}
async function pump() {
  if (running || !dirty) return;
  running = true;
  dirty = false;
  const busy = setTimeout(() => $('stage').classList.add('busy'), 250);
  const { loadout } = app.ui;
  const { save } = app;
  let plan;
  try { plan = await run('plan', { save, rawClass: app.raw, loadout }); } catch (e) { plan = { error: e.message, cards: [], missed: [], levels: {} }; }
  running = false;
  clearTimeout(busy);
  $('stage').classList.remove('busy');
  if (loadout === app.ui.loadout && !dirty) { app.plan = plan; app.planned = save; draw(); }
  if (dirty) pump();
}

const past = [];
function store() {
  if (app.share.viewing) return; // someone else's build is never written over yours
  writeSave(storage, app.save);
  syncShared();
}
function update(fn, { plan = true } = {}) {
  const next = structuredClone(app.save);
  fn(next);
  past.push(app.save);
  if (past.length > 60) past.shift();
  app.save = next;
  app.cls = withLearnedPools(app.base, next.learnedPools);
  store();
  draw();
  if (plan) replan();
}
const editPreset = fn => { const { id } = app.preset(); update(s => fn(s.presets.find(p => p.id === id), s)); };
const editCard = fn => update(s => {
  const card = cardAt(s.character, app.ui.sel);
  fn(card);
  delete card.detailMissing;
});

// Pinning by hand overrules an earlier swap on the Chalice, and unpinning drops the pick.
function pin(s, skill, on = true) {
  s.pins = on ? [...new Set([...s.pins, skill])].slice(0, 4) : s.pins.filter(x => x !== skill);
  if (on && s.bans.chalice) s.bans.chalice = s.bans.chalice.filter(x => x !== skill);
  if (!on && s.picks.chalice) delete s.picks.chalice[skill];
}

function setTier(skill, tier) {
  editPreset((p, s) => {
    const cfg = p.skills[skill] ?? { target: null };
    const passive = app.cls.byId.get(skill).type === 'passive';
    p.skills[skill] = { target: cfg.target ?? (passive || tier === 'none' ? null : 20), tier };
    if (passive && tier === 'must' && !s.pins.includes(skill) && s.pins.length < 4) pin(s, skill);
    if (tier === 'none') s.pins = s.pins.filter(x => x !== skill);
  });
}

function setNumber(id, raw) {
  const [, kind, skill] = id.match(/^(base|ring|target)-(.+)$/);
  if (kind === 'base') update(s => { s.character.base[skill] = clampInt(raw, 0, 40); });
  if (kind === 'ring') update(s => setRingLevel(s.character, skill, clampInt(raw, 0, 12)));
  if (kind === 'target') {
    const target = raw === '' || Number(raw) <= 0 ? null : clampInt(raw, 1, 40);
    editPreset(p => {
      const tier = p.skills[skill]?.tier ?? 'none';
      p.skills[skill] = { target, tier: tier === 'none' && target != null ? 'must' : tier };
    });
  }
}

function armed(btn, text) {
  if (btn.dataset.armed) return true;
  const old = btn.textContent;
  btn.dataset.armed = 1;
  btn.textContent = text;
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = old; } }, 3500);
  return false;
}
const say = (key, text, bad = false) => { app.ui[key] = { text, bad }; draw(); };
const replaceSave = next => { app.ui.sel = 'chalice'; update(s => { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, next); }); };

const acts = {
  loadout(b) {
    app.ui.loadout = b.dataset.v;
    app.ui.renaming = false;
    app.ui.editLine = null;
    if (app.ui.sel.includes('.')) app.ui.sel = `${b.dataset.v}.${slotOf(app.ui.sel)}`;
    if (!app.save.planTogether) app.plan = null;
    draw();
    replan();
  },
  select(b) {
    const { key } = b.dataset;
    if (key.includes('.')) app.ui.loadout = key.split('.')[0];
    if (app.ui.sel !== key) app.ui.editLine = null;
    app.ui.sel = key;
    draw();
    const box = $('s-card').getBoundingClientRect();
    if (b.closest('.steps') && (box.top < 0 || box.top > innerHeight * 0.7)) $('s-card').scrollIntoView({ block: 'start' });
  },
  step(b) {
    const el = $(b.dataset.for);
    const d = Number(b.dataset.d);
    if (el.value === '' && d < 0) return;
    const from = el.value === '' ? (app.cls.byId.get(el.id.slice(7))?.type === 'passive' ? 10 : 19) : Number(el.value);
    setNumber(el.id, String(Math.max(0, from + d)));
  },
  goto(b) {
    const id = b.dataset.v;
    if (id === 'import' && !app.ui.open.includes(id)) { app.ui.open = [...app.ui.open, id]; draw(); }
    (id === 'import' ? document.querySelector('[data-fold=import]') : $(`s-${id}`)).scrollIntoView();
  },
  tier: b => setTier(b.dataset.skill, b.dataset.v),
  undo: () => {
    if (!past.length) return;
    app.save = past.pop();
    app.cls = withLearnedPools(app.base, app.save.learnedPools);
    app.ui.editLine = null;
    store();
    draw();
    replan();
  },
  jump: b => {
    acts.select(b);
    $('stage').scrollIntoView({ block: 'start', behavior: 'smooth' });
  },
  done: () => {
    const key = app.ui.sel;
    const c = planCard(app, key);
    if (!c) return;
    const set = c.set ?? cardAt(app.save.character, key)?.set ?? 'protection';
    if ($('stage').getBoundingClientRect().bottom < 200) $('stage').scrollIntoView({ block: 'start' });
    fx.burst($(`k-${key.replace('.', '-')}`), set);
    update(s => setCard(s.character, key, { slot: c.slot, set, grade: 'unique', plus: 5, effects: Object.entries(c.split).map(([skill, lv]) => ({ skill, lv })) }));
  },
  share: () => {
    const name = $('share-name').value.trim();
    if (name.length < 2) return shareSay('Enter a name of 2 characters or more.', true);
    const mine = { name, key: shared.newKey() };
    shareRun(async () => {
      await shared.saveBuild(name, mine.key, forSharing(app.save));
      app.share.mine = mine;
      try { storage?.setItem('aion2-arcana-share', JSON.stringify(mine)); } catch { /* the list still has the build */ }
      await loadNames();
      return 'Shared. Others can now pick your name in this list.';
    });
  },
  unshare: b => {
    if (!armed(b, 'Press again to remove it')) return;
    shareRun(async () => {
      await shared.removeBuild(app.share.mine.name, app.share.mine.key);
      app.share.mine = null;
      try { storage?.removeItem('aion2-arcana-share'); } catch { /* nothing kept */ }
      await loadNames();
      return 'Removed from the list.';
    });
  },
  'view-mine': () => view(null),
  take: b => {
    if (!armed(b, 'This replaces your build. Press again')) return;
    const copy = app.save;
    const own = app.share.own;
    app.share.viewing = null;
    app.share.own = null;
    app.save = own;
    past.length = 0;
    replaceSave(copy);
  },
  both: () => update(s => { s.planTogether = true; }),
  line: b => { app.ui.editLine = app.ui.editLine === b.dataset.v ? null : b.dataset.v; draw(); },
  'pick-lv': b => {
    const { skill } = b.dataset;
    update(s => { (s.picks[app.ui.sel] ??= {})[skill] = Number(b.dataset.v); });
  },
  swap: b => {
    const { from, v } = b.dataset;
    const key = app.ui.sel;
    app.ui.editLine = null;
    update(s => {
      const p = (s.picks[key] ??= {});
      delete p[from];
      p[v] = 0;
      s.bans[key] = [...new Set([...(s.bans[key] ?? []), from])].filter(x => x !== v);
      if (key === 'chalice') s.pins = s.pins.filter(x => x !== from);
    });
  },
  unpick: () => {
    app.ui.editLine = null;
    const key = app.ui.sel;
    const { skills } = app.preset();
    update(s => {
      const back = key === 'chalice' ? (s.bans.chalice ?? []).filter(x => app.cls.byId.get(x).type === 'passive' && ['must', 'important'].includes(skills[x]?.tier)) : [];
      delete s.picks[key];
      delete s.bans[key];
      s.pins = [...new Set([...s.pins, ...back])].slice(0, 4);
    });
  },
  'card-add': () => update(s => {
    const slot = slotOf(app.ui.sel);
    const p = app.preset();
    let set = (app.ui.sel.includes('.') ? p.sets.four : p.sets.two) || 'protection';
    if (slot === 'scales' && ['vigor', 'magic'].includes(set)) set = 'protection';
    setCard(s.character, app.ui.sel, { slot, set, grade: 'unique', plus: 5, effects: [] });
  }),
  'card-del': () => update(s => setCard(s.character, app.ui.sel, null)),
  set: b => editCard(c => { c.set = b.dataset.v; }),
  skill: b => editCard(c => {
    const s = b.dataset.v;
    if (c.effects.some(e => e.skill === s)) c.effects = c.effects.filter(e => e.skill !== s);
    else if (c.effects.length < 4) c.effects.push({ skill: s, lv: 1 });
  }),
  lv: b => editCard(c => { c.effects.find(e => e.skill === b.dataset.skill).lv = Number(b.dataset.v); }),
  clear: () => update(s => { s.character = { ...defaultSave(app.base).character }; s.picks = {}; s.bans = {}; }),
  recompute: () => update(s => {
    const next = recomputeBase(s.character);
    if (next) Object.assign(s.character.base, next);
    s.character.uncertain = [];
  }),
  'preset-copy': () => {
    const src = app.preset();
    update(s => {
      const id = uniquePresetId(s, `${src.loadout}-copy`);
      s.presets.push({ ...structuredClone(src), id, name: `${src.name} (copy)` });
      s.active[src.loadout] = id;
    });
  },
  'preset-name': () => { app.ui.renaming = !app.ui.renaming; draw(); $('preset-name')?.select(); },
  'preset-del': b => {
    if (!armed(b, 'Press again to delete')) return;
    const { id, loadout } = app.preset();
    update(s => { s.presets = s.presets.filter(p => p.id !== id); s.active[loadout] = s.presets.find(p => p.loadout === loadout).id; });
  },
  'copy-bm': () => copyText(bookmarkletHref()).then(ok => say('importMsg', ok ? 'Code copied. Paste it into the address of a new bookmark.' : 'Could not copy. Drag the link to your bookmarks bar.', !ok)),
  import: () => {
    const text = $('imp-text').value.trim();
    if (!text) return say('importMsg', 'Paste your character data first.', true);
    let parsed;
    try { parsed = parseImport(JSON.parse(text), app.cls); } catch (e) { return say('importMsg', e instanceof SyntaxError ? 'That text is not character data.' : e.message, true); }
    app.ui.importWarnings = parsed.warnings;
    app.ui.importMsg = { text: `Imported. Your equipped cards are in ${LOADOUT_NAMES[app.ui.loadout]}.` };
    $('imp-text').value = '';
    update(s => Object.assign(s, applyImport(s, parsed, app.ui.loadout)));
  },
  'reset-rules': b => { if (armed(b, 'Press again to reset')) update(s => { s.rules = mergeRules({}); }); },
  export: () => copyText(exportCode(app.save)).then(ok => { if (!ok) $('io-out').select(); say('ioMsg', ok ? 'Copied.' : 'Could not copy. The text is selected, so copy it yourself.', !ok); }),
  restore: b => {
    const text = $('io-in').value.trim();
    if (!text) return say('ioMsg', 'Paste a backup first.', true);
    if (!armed(b, 'This replaces everything. Press again')) return;
    try {
      const next = importCode(text, app.base);
      app.ui.ioMsg = { text: 'Restored.' };
      $('io-in').value = '';
      replaceSave(next);
    } catch (e) { say('ioMsg', e.message, true); }
  },
  wipe: b => { if (armed(b, 'Press again to delete everything')) { app.ui.ioMsg = { text: 'Deleted.' }; replaceSave(defaultSave(app.base)); } },
};

/* shared builds */
const forSharing = save => {
  const { sample, imported, uncertain, ...character } = save.character;
  return { version: save.version, character, presets: save.presets, active: save.active, planTogether: save.planTogether, pins: save.pins, picks: save.picks, bans: save.bans };
};
function shareSay(text, bad = false) { app.share.msg = text ? { text, bad } : null; draw(); }
async function shareRun(fn) {
  app.share.busy = true;
  draw();
  let text = ''; let bad = false;
  try { text = await fn(); } catch (e) { text = e.message; bad = true; }
  app.share.busy = false;
  shareSay(text, bad);
}
async function loadNames() { app.share.names = (await shared.listBuilds() ?? []).filter(n => typeof n?.name === 'string'); }
let syncTimer = 0;
function syncShared() {
  if (!shared.enabled || !app.share.mine) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    const { mine, viewing, own } = app.share;
    if (!mine) return;
    try {
      await shared.saveBuild(mine.name, mine.key, forSharing(viewing ? own : app.save));
      if (app.share.msg?.bad) shareSay('');
    } catch (e) { shareSay(`Your last change is not in the list yet. ${e.message}`, true); }
  }, 1500);
}
function show(save) {
  app.save = save;
  app.cls = withLearnedPools(app.base, save.learnedPools);
  app.plan = null;
  app.ui.editLine = null;
  past.length = 0;
  draw();
  replan();
}
async function view(name) {
  if (!name) {
    const { own } = app.share;
    if (!own) return;
    Object.assign(app.share, { viewing: null, own: null, msg: null });
    show(own);
    return;
  }
  await shareRun(async () => {
    const raw = await shared.getBuild(name);
    if (!raw) throw new Error('That build is no longer shared.');
    const save = cleanShared(raw, app.base);
    app.share.own ??= app.save;
    app.share.viewing = name;
    show(save);
    return '';
  });
}

document.addEventListener('click', e => {
  if (e.target.closest('a[data-bm]')) { e.preventDefault(); say('importMsg', 'Drag this link to your bookmarks bar. It does nothing here.'); return; }
  const b = e.target.closest('button[data-act]');
  if (b) acts[b.dataset.act]?.(b);
});
document.addEventListener('toggle', e => {
  const id = e.target.dataset?.fold;
  if (!id) return;
  app.ui.open = e.target.open ? [...new Set([...app.ui.open, id])] : app.ui.open.filter(x => x !== id);
}, true);
document.addEventListener('change', e => {
  const t = e.target;
  if (/^(base|ring|target)-/.test(t.id)) {
    // Wait for the focus to move on, so that Tab still lands in the next field.
    const v = t.value;
    setTimeout(() => { setNumber(t.id, v); const el = $(t.id); if (el) el.value = el.defaultValue; });
  }
 
  else if (t.id.startsWith('pin-')) update(s => pin(s, t.id.slice(4), t.checked));
  else if (t.id === 'only') { app.ui.only = t.checked; draw(); }
  else if (t.id === 'who') view(t.value);
  else if (t.id === 'together') update(s => { s.planTogether = t.checked; });
  else if (t.id === 'preset') update(s => { s.active[app.ui.loadout] = t.value; });
  else if (t.id === 'preset-name') { app.ui.renaming = false; const n = t.value.trim(); editPreset(p => { p.name = n || p.name; }); }
  else if (t.id === 'set-two' || t.id === 'set-four') editPreset(p => { p.sets[t.id.slice(4)] = t.value; });
  else if (t.id === 'card-grade') editCard(c => { c.grade = t.value; c.plus = Math.min(c.plus, GRADES[t.value][1]); });
  else if (t.id === 'card-plus') editCard(c => { c.plus = Number(t.value); });
  else if (t.dataset.path) {
    const { path } = t.dataset;
    const n = Number(t.value);
    const v = t.value === '' || !(n >= 0) ? getPath(DEFAULT_RULES, path) : isInt(path) ? Math.round(n) : n;
    update(s => { setPath(s.rules, path, path === 'effectCap' ? clampInt(v, 1, 6) : v); });
  }
});

/* first visit: a marked sample character, so the plan has something to show */
function sample(ch) {
  const card = (set, plus, ...fx) => ({ grade: 'unique', set, plus, effects: fx.map(([skill, lv]) => ({ skill, lv })) });
  const put = (key, c) => setCard(ch, key, { slot: slotOf(key), ...c });
  put('chalice', card('protection', 5, ['overhead-slam', 3], ['experienced-counterstrike', 3], ['murderous-burst', 2], ['keen-strike', 1]));
  put('parchment', card('protection', 2, ['ruinous-blow', 2], ['overhead-slam', 1], ['aerial-snare', 2], ['leaping-slam', 1]));
  put('pve.compass', card('punishment', 5, ['rending-blow', 2], ['sword-aura-rampage', 4], ['defiance', 2], ['rush-strike', 1]));
  put('pve.bell', card('punishment', 5, ['survival-stance', 4], ['attack-preparation', 3], ['blood-absorption', 1], ['destructive-impulse', 1]));
  put('pve.mirror', card('punishment', 5, ['impact-hit', 3], ['murderous-burst', 2], ['protection-armor', 2], ['identify-weakness', 2]));
  for (const s of ['ruinous-blow', 'overhead-slam']) setRingLevel(ch, s, 2);
  setRingLevel(ch, 'sword-aura-rampage', 1);
  ch.sample = true;
}
const isBlank = ({ character: c }) => !Object.keys(c.base).length && !Object.values(c.shared).some(Boolean)
  && !Object.values(c.loadouts).some(l => Object.values(l).some(Boolean)) && c.rings.every(r => !r.lines.length);

async function start(hot) {
  try {
    app.raw = await (await fetch('data/gladiator.json')).json();
  } catch (e) {
    $('s-spread').innerHTML = '<div class="wrap"><h2>The skill data did not load</h2><p>Reload the page to try again.</p></div>';
    return;
  }
  app.base = indexClass(app.raw);
  const first = !storage?.getItem('aion2-arcana-planner');
  app.save = loadSave(storage, app.base).save;
  if (hot?.save) try { app.save = migrate(hot.save, app.base); } catch { /* keep the stored save */ }
  if (hot?.ui && 'loadout' in hot.ui) Object.assign(app.ui, hot.ui);
  if (first && isBlank(app.save)) sample(app.save.character);
  app.cls = withLearnedPools(app.base, app.save.learnedPools);
  window.claude?.hot?.snapshot?.(() => ({ save: app.share.own ?? app.save, ui: app.ui }));
  draw();
  replan();
  fx.start();
  new IntersectionObserver(([e]) => $('s-bar').classList.toggle('on', !e.isIntersecting && e.boundingClientRect.top < 0)).observe($('stage'));
  if (shared.enabled) {
    $('s-share').hidden = false;
    try { app.share.mine = JSON.parse(storage?.getItem('aion2-arcana-share') ?? 'null'); } catch { /* not shared from here */ }
    loadNames().then(draw, e => shareSay(e.message, true));
  }
}
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(d => start(d ?? {}));
else start(hot?.data ?? {});
