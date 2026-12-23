import { indexClass } from './classdata.js';
import { planInputFrom } from './store.js';
import { planBuild } from './planner.js';

export function runTask(type, { save, rawClass, loadout }) {
  if (type !== 'plan') throw new Error(`Unknown task: ${type}`);
  return planBuild(planInputFrom(save, indexClass(rawClass), loadout));
}
