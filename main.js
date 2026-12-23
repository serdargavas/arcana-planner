import { indexClass, withLearnedPools } from './engine/classdata.js';
import { loadSave, writeSave, migrate, cleanShared, defaultSave, setCard, presetById, uniquePresetId, importCode, exportCode } from './engine/store.js';
import { cardAt, slotKeysFor, setRingLevel } from './engine/score.js';
import { setPath, getPath, mergeRules, DEFAULT_RULES } from './engine/rules.js';
import { parseImport, applyImport, recomputeBase } from './engine/importer.js';
import { bookmarkletHref } from './engine/bookmarklet.js';
import { run } from './ui/runner.js';
import { clampInt, copyText, slotOf, GRADES, LOADOUT_NAMES } from './ui/common.js';
import { spreadHTML, stepsHTML, cardHTML, barHTML, planCard } from './ui/result.js';
import { skillsHTML, shareHTML, canEdit } from './ui/skills.js';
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
  // viewing: name of the shared build on screen, or null for the draft kept in this browser
  share: { names: [], viewing: null, secrets: Object.create(null), draft: false, form: '', shown: '', msg: null, busy: false, state: '' },
  draft: null,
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
    switch: app.save.solo ? `<div class="solo"><b>${LOADOUT_NAMES[app.save.solo]} only</b><button class="link" data-act="unsolo">Add ${LOADOUT_NAMES[app.save.solo === 'pve' ? 'pvp' : 'pve']}</button></div>` : `<div class="seg" role="group" aria-label="Build">${Object.entries(LOADOUT_NAMES).map(([l, t]) => `<button id="b-${l}" data-act="loadout" data-v="${l}" aria-pressed="${app.ui.loadout === l}">${t}</button>`).join('')}</div>`,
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
  const now = { build: `${app.ui.loadout}|${app.share.viewing}`, ready: Boolean(app.plan), sel: app.ui.sel, title: document.querySelector('.head h2')?.textContent, cost: document.querySelector('.cost')?.textContent, steps: $('s-steps').textContent, cards: cards.map(c => `${c.querySelector('.tag')?.textContent}|${[...c.querySelectorAll('.ic')].map(i => i.title + i.querySelector('i')?.textContent)}`) };
  fx.tint(cards.find(c => c.getAttribute('aria-pressed') === 'true')?.querySelector('img')?.className);
  const was = faces;
  faces = now;
  if (!was || was.build !== now.build) fx.deal(cards);
  else if (app.plan) cards.forEach((c, i) => { if (!now.cards[i].startsWith('undefined') && now.cards[i] !== was.shown?.[i]) fx.flip(c); });
  now.shown = now.cards.map((c, i) => (c.startsWith('undefined') ? was?.shown?.[i] ?? c : c));
  if (was && was.sel !== now.sel) fx.rise(document.querySelectorAll('#s-card .panel > *'));
  else if (was && !was.ready && now.ready) fx.rise(document.querySelectorAll('#s-card .cols > :first-child > *, .cost > *'));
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
  if (loadout === app.ui.loadout && save === app.save && !dirty) { app.plan = plan; app.planned = save; draw(); }
  if (dirty) pump();
}

const past = [];
function store() {
  const { viewing, secrets } = app.share;
  if (viewing === null) {
    app.draft = app.save;
    app.share.draft = true;
    writeSave(storage, app.save);
  } else if (viewing in secrets) queueSave(); // without the secret, changes stay on this screen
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
  form: b => openForm(app.share.form === b.dataset.v ? '' : b.dataset.v),
  lock: () => {
    const { viewing } = app.share;
    flush().then(() => { forget(viewing); shareSay(`Locked. This browser no longer knows the secret of ${viewing}.`); });
  },
  link: () => copyText(location.href.split('#')[0] + hashOf(app.share.viewing)).then(ok => shareSay(ok ? 'Link copied.' : 'Could not copy. The address of this page is the link.', !ok)),
  remove: b => {
    if (!armed(b, 'Press again to delete it for everyone')) return;
    const { viewing, secrets } = app.share;
    shareRun(async () => {
      dropQueue();
      await shared.removeBuild(viewing, secrets[viewing]);
      forget(viewing);
      await loadNames();
      closeForm();
      await openBuild(first());
      return `${viewing} is deleted.`;
    });
  },
  unsolo: () => update(s => { s.solo = null; }),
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
const SECRETS = 'aion2-arcana-secrets';
const LAST = 'aion2-arcana-last';
const keep = (k, v) => { try { storage?.setItem(k, v); } catch { /* only lasts until the page closes */ } };
const hashOf = name => (name === null ? '' : `#${encodeURIComponent(name)}`);
const forSharing = save => {
  const { sample, imported, uncertain, ...character } = save.character;
  return { version: save.version, character, presets: save.presets, active: save.active, planTogether: save.planTogether, solo: save.solo, pins: save.pins, picks: save.picks, bans: save.bans, rules: save.rules, learnedPools: save.learnedPools };
};
function remember(name, secret) { app.share.secrets[name] = secret; keep(SECRETS, JSON.stringify(app.share.secrets)); }
function forget(name) { delete app.share.secrets[name]; keep(SECRETS, JSON.stringify(app.share.secrets)); }

function shareSay(text, bad = false) { app.share.msg = text ? { text, bad } : null; draw(); }
async function shareRun(fn) {
  if (app.share.busy) return;
  app.share.busy = true;
  app.share.msg = null;
  draw();
  let text = ''; let bad = false;
  try { text = await fn(); } catch (e) { text = e.message; bad = true; }
  app.share.busy = false;
  shareSay(text, bad);
}
async function loadNames() { app.share.names = (await shared.listBuilds() ?? []).filter(n => typeof n?.name === 'string'); }
const listed = name => app.share.names.find(n => n.name.toLowerCase() === name?.toLowerCase())?.name;
// The build to open when none was asked for: the main one, or else the draft.
const first = () => app.share.names.find(n => n.main)?.name ?? null;

function openForm(form) {
  const { share } = app;
  share.form = form;
  share.msg = null;
  if (form) share.shown = form; // a closing form keeps its content while it folds away
  draw();
  if (!form) return;
  const el = $(`f-${form}`);
  el.reset();
  el.querySelector('input').focus({ preventScroll: true });
}
const closeForm = () => { app.share.form = ''; };

const forms = {
  'f-unlock': () => {
    const secret = $('u-secret').value;
    const { viewing } = app.share;
    if (!secret) return shareSay('Enter the secret first.', true);
    return shareRun(async () => {
      await shared.checkSecret(viewing, secret);
      remember(viewing, secret);
      $('f-unlock').reset();
      closeForm();
      // Start from what is stored, not from changes tried before unlocking.
      await openBuild(viewing);
      return `You can edit ${viewing} now.`;
    });
  },
  'f-create': () => {
    const name = $('c-name').value.trim();
    const secret = $('c-secret').value;
    const solo = $('c-solo').value || null;
    const from = $('c-from').value;
    if (name.length < 2) return shareSay('Enter a name of 2 characters or more.', true);
    if (secret.length < 6) return shareSay('Enter a secret of 6 characters or more.', true);
    return shareRun(async () => {
      let source = from === 'screen' ? app.save : from === 'draft' ? app.draft : defaultSave(app.base);
      if (from.startsWith('name:')) {
        const raw = await shared.getBuild(from.slice(5));
        if (!raw) throw new Error('The build to copy is no longer in the list.');
        source = cleanShared(raw, app.base);
      }
      const save = structuredClone(source);
      save.solo = solo;
      if (solo) save.planTogether = false;
      await shared.createBuild(name, secret, forSharing(save));
      remember(name, secret);
      $('f-create').reset();
      closeForm();
      await loadNames();
      await openBuild(name);
      return `${name} is in the list. Keep its secret somewhere safe.`;
    });
  },
  'f-settings': () => {
    const name = $('s-name').value.trim();
    const secret = $('s-secret').value;
    const { viewing, secrets } = app.share;
    if (!name && !secret) return shareSay('Enter a new name or a new secret.', true);
    if (name && name.length < 2) return shareSay('Enter a name of 2 characters or more.', true);
    if (secret && secret.length < 6) return shareSay('Enter a secret of 6 characters or more.', true);
    return shareRun(async () => {
      await flush();
      const old = secrets[viewing];
      await shared.changeBuild(viewing, old, name || null, secret || null);
      forget(viewing);
      const now = name || viewing;
      remember(now, secret || old);
      app.share.viewing = now;
      mark();
      $('f-settings').reset();
      closeForm();
      await loadNames();
      return 'Settings saved.';
    });
  },
};

/* saving: the newest version waits a moment, then goes out; one request at a time */
let queued = null;
let sending = Promise.resolve();
let saveTimer = 0;
const setState = state => { if (app.share.state !== state) { app.share.state = state; draw(); } };
function queueSave() {
  const { viewing, secrets } = app.share;
  queued = { name: viewing, secret: secrets[viewing], data: forSharing(app.save) };
  app.share.state = 'saving';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 900);
}
function dropQueue() { clearTimeout(saveTimer); queued = null; }
function flush(last = false) {
  clearTimeout(saveTimer);
  const job = queued;
  queued = null;
  if (!job) return sending;
  sending = sending.then(async () => {
    try {
      await shared.saveBuild(job.name, job.secret, job.data, last);
      if (app.share.viewing === job.name && !queued) { if (app.share.msg?.bad) app.share.msg = null; setState('saved'); }
    } catch (e) {
      queued ??= job; // goes out with the next change
      app.share.state = 'failed';
      shareSay(`Your last change to ${job.name} is not saved yet. ${e.message}`, true);
    }
  });
  return sending;
}
addEventListener('pagehide', () => { flush(true); });

/* opening a build: everything is fetched, planned and loaded before it replaces what is on screen */
function mark() {
  const { viewing } = app.share;
  keep(LAST, JSON.stringify(viewing));
  history.replaceState(null, '', location.pathname + location.search + hashOf(viewing));
}
const within = (p, ms) => Promise.race([p, new Promise(res => { setTimeout(res, ms); })]);
const picture = src => { const i = new Image(); i.src = src; return i.decode().catch(() => {}); };
let opening = 0;
async function openBuild(name) {
  const turn = ++opening;
  loader(name === null ? 'Opening your draft' : `Opening ${name}`);
  try {
    await flush();
    let save = app.draft;
    if (name !== null) {
      const raw = await shared.getBuild(name);
      if (!raw) throw new Error('That build is no longer in the list.');
      save = cleanShared(raw, app.base);
    }
    const loadout = save.solo ?? app.ui.loadout;
    let plan;
    try { plan = await run('plan', { save, rawClass: app.raw, loadout }); } catch (e) { plan = { error: e.message, cards: [], missed: [], levels: {} }; }
    if (turn !== opening) return;
    dirty = false;
    clearTimeout(timer);
    past.length = 0;
    app.save = save;
    app.planned = save;
    app.plan = plan;
    app.cls = withLearnedPools(app.base, save.learnedPools);
    Object.assign(app.ui, { loadout, editLine: null, renaming: false, sel: app.ui.sel.includes('.') ? `${loadout}.${slotOf(app.ui.sel)}` : app.ui.sel });
    Object.assign(app.share, { viewing: name, state: '' });
    if (shared.enabled) mark();
    await within(Promise.all([...spreadHTML(app).matchAll(/src="([^"]+)"/g)].map(m => picture(m[1])).concat(document.fonts?.ready ?? [])), 2500);
    if (turn !== opening) return;
    draw();
  } finally {
    if (turn === opening) loader(null);
  }
}
function loader(text) {
  const el = $('loader');
  if (text) el.querySelector('p').textContent = text;
  el.classList.toggle('off', !text);
  $('app').classList.toggle('loading', Boolean(text));
  if (!text) { el.classList.remove('first'); fx.reveal(document.querySelectorAll('#s-steps, #s-card, #s-skills > h2, #s-skills > p, .setup, .grp > h3, .tr:not(.th), #s-more details')); }
}
const view = name => {
  if (app.share.form !== 'create') closeForm();
  return shareRun(async () => {
    try { await openBuild(name); } catch (e) { drawn['s-share'] = null; throw e; }
    return '';
  });
};
document.addEventListener('submit', e => { if (forms[e.target.id]) { e.preventDefault(); forms[e.target.id](); } });
addEventListener('hashchange', () => {
  let name = null;
  try { name = listed(decodeURIComponent(location.hash.slice(1))); } catch { /* not a build link */ }
  if (name && name !== app.share.viewing) view(name);
});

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
  else if (t.id === 'who') view(t.value || null);
  else if (t.id === 'solo') update(s => { s.solo = t.checked ? app.ui.loadout : null; if (s.solo) s.planTogether = false; });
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
    loader(null);
    $('s-spread').innerHTML = '<div class="wrap"><h2>The skill data did not load</h2><p>Reload the page to try again.</p></div>';
    return;
  }
  app.base = indexClass(app.raw);
  const fresh = !storage?.getItem('aion2-arcana-planner');
  app.save = loadSave(storage, app.base).save;
  if (hot?.save) try { app.save = migrate(hot.save, app.base); } catch { /* keep the stored save */ }
  if (hot?.ui && 'loadout' in hot.ui) Object.assign(app.ui, hot.ui);
  if (fresh && isBlank(app.save)) sample(app.save.character);
  app.draft = app.save;
  app.share.draft = !fresh;
  app.cls = withLearnedPools(app.base, app.save.learnedPools);
  window.claude?.hot?.snapshot?.(() => ({ save: app.draft, ui: app.ui }));
  fx.start();
  new IntersectionObserver(([e]) => $('s-bar').classList.toggle('on', !e.isIntersecting && e.boundingClientRect.top < 0)).observe($('stage'));
  let name = null;
  if (shared.enabled) {
    $('s-share').hidden = false;
    try { Object.assign(app.share.secrets, JSON.parse(storage?.getItem(SECRETS) ?? '{}')); storage?.removeItem('aion2-arcana-share'); } catch { /* nothing remembered */ }
    try {
      await loadNames();
      let asked; let last;
      try { asked = decodeURIComponent(location.hash.slice(1)); last = JSON.parse(storage?.getItem(LAST) ?? 'null'); } catch { /* open the main one */ }
      name = listed(asked) ?? listed(last) ?? first();
      if (asked && !listed(asked)) app.share.msg = { text: `${asked} is not in the list.`, bad: true };
    } catch (e) { app.share.msg = { text: e.message, bad: true }; }
  }
  try { await openBuild(name); } catch (e) {
    app.share.msg = { text: e.message, bad: true };
    await openBuild(null);
  }
}
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(d => start(d ?? {}));
else start(hot?.data ?? {});
