// Import, game values and backup, folded away below the planner.
import { esc } from './common.js';
import { bookmarkletHref } from '../engine/bookmarklet.js';
import { exportCode } from '../engine/store.js';
import { getPath, DEFAULT_RULES } from '../engine/rules.js';

const f = n => `${n} filter${n > 1 ? 's' : ''}`;
// [path, label, checked in game]
const VALUES = [
  ...[1, 2, 3, 4].flatMap(n => [[`transmute.${n - 1}.crystal`, `Transmute, ${f(n)}: crystals`, 1], [`transmute.${n - 1}.kinah`, `Transmute, ${f(n)}: kinah`, 1]]),
  ['redist.crystal', 'Redistribute, per roll: crystals', 1],
  ['redist.kinah', 'Redistribute, per roll: kinah', 1],
  ['enhanceKinah.unique', 'Unique card to +5: kinah'],
  ['enhanceKinah.epic', 'Epic card to +4: kinah'],
  ['effectCap', 'Highest level of one skill on a card'],
  ['temple.energyPerClaim', 'Temple: Odyle per claim', 1],
  ['temple.uniquePerClaim', 'Temple: Unique cards per claim'],
  ['temple.setCount', 'Temple: sets that can drop'],
  ...['chalice', 'parchment', 'compass', 'bell', 'mirror', 'scales'].map(s => [`temple.slotWeight.${s}`, `Temple: share of ${s[0].toUpperCase()}${s.slice(1)} drops`]),
  ['claimLimit', 'Most claims to wait for one card before transmuting', 2],
  ['claimWeight', 'Crystals one claim is worth to you', 2],
  ['maxRolls', 'Most redistribute rolls for one card', 2],
];
export const isInt = path => !/slotWeight|uniquePerClaim|claimWeight/.test(path);

export function moreHTML(app) {
  const { ui, save } = app;
  const fold = (id, title, body) => `<details data-fold="${id}"${ui.open.includes(id) ? ' open' : ''}><summary>${title}</summary><div class="body">${body}</div></details>`;
  const msg = (id, m) => `<p id="${id}" role="status" class="${m?.bad ? 'bad' : ''}">${esc(m?.text ?? '')}</p>`;
  const value = ([path, label, known]) => `<label for="v-${path.replaceAll('.', '-')}"><span>${label}${known ? '' : ' <span class="mute small">(unconfirmed)</span>'}${getPath(save.rules, path) !== getPath(DEFAULT_RULES, path) ? ' <span class="mute small">(changed)</span>' : ''}</span><input class="text" id="v-${path.replaceAll('.', '-')}" data-path="${path}" type="number" min="0" step="any" inputmode="decimal" value="${esc(getPath(save.rules, path))}"></label>`;
  return fold('import', 'Import my character', `<ol>
      <li>Drag this to your bookmarks bar: <a class="bm" href="${esc(bookmarkletHref())}" data-bm>AION2 to Planner</a> or <button class="link" data-act="copy-bm">copy its code</button> into a new bookmark.</li>
      <li>Open your character on aion2.plaync.com and press the bookmark. It copies your data.</li>
      <li>Paste it here. The cards you wear go to the build shown at the top of this page.</li></ol>
      <textarea id="imp-text" aria-label="Character data"></textarea>
      <div class="row"><button class="btn go" data-act="import">Import character</button></div>${msg('imp-msg', ui.importMsg)}
      ${ui.importWarnings?.length ? `<ul class="mute small">${ui.importWarnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}`)
    + fold('values', 'Costs and drop rates', `<p class="mute">Unconfirmed values come from community sources. Correct them if the game shows something else.</p>
      <div class="vals">${VALUES.map(value).join('')}</div><div><button class="btn" data-act="reset-rules">Reset to defaults</button></div>`)
    + fold('backup', 'Back up or move my data', `<div class="row"><button class="btn" data-act="export">Copy backup</button></div>
      <textarea id="io-out" readonly aria-label="Backup text">${esc(exportCode(save))}</textarea>
      <label class="f">Restore from a backup<textarea id="io-in"></textarea></label>
      <div class="row"><button class="btn" data-act="restore">Restore</button><button class="btn" data-act="wipe">Delete everything</button></div>${msg('io-msg', ui.ioMsg)}`);
}
