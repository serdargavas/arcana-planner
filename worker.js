import { runTask } from './engine/tasks.js';

self.onmessage = e => {
  const { id, type, payload } = e.data;
  try {
    self.postMessage({ id, ok: true, result: runTask(type, payload) });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err.message });
  }
};
