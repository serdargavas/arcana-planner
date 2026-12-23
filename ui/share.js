// Shared builds: a small client for the four database functions in supabase/schema.sql.
import { SHARE } from '../config.js';

export const enabled = Boolean(SHARE.url);

async function call(fn, args = {}) {
  let res;
  try {
    res = await fetch(`${SHARE.url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: SHARE.key },
      body: JSON.stringify(args),
    });
  } catch {
    throw new Error('Could not reach the build list. Check your connection.');
  }
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(/^[A-Z][\w ,.'-]+$/.test(body?.message ?? '') ? body.message : 'The build list did not answer. Try again.');
  return body;
}

export const listBuilds = () => call('list_builds');
export const getBuild = name => call('get_build', { p_name: name });
export const saveBuild = (name, key, data) => call('save_build', { p_name: name, p_key: key, p_data: data });
export const removeBuild = (name, key) => call('remove_build', { p_name: name, p_key: key });
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');
