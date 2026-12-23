import { runTask } from '../engine/tasks.js';

let worker = null;
let failed = false;
let seq = 0;
const pending = new Map();

function getWorker() {
  if (failed || worker) return worker;
  try {
    worker = new Worker(new URL('../worker.js', import.meta.url), { type: 'module' });
  } catch {
    failed = true;
    return null;
  }
  worker.onmessage = ({ data }) => {
    const job = pending.get(data.id);
    pending.delete(data.id);
    if (data.ok) job?.resolve(data.result);
    else job?.reject(new Error(data.error));
  };
  worker.onerror = e => {
    e.preventDefault?.();
    failed = true;
    worker = null;
    for (const job of pending.values()) job.local();
    pending.clear();
  };
  return worker;
}

export function run(type, payload) {
  return new Promise((resolve, reject) => {
    const local = () => setTimeout(() => { try { resolve(runTask(type, payload)); } catch (e) { reject(e); } });
    const w = getWorker();
    if (!w) { local(); return; }
    const id = ++seq;
    pending.set(id, { resolve, reject, local });
    w.postMessage({ id, type, payload });
  });
}
