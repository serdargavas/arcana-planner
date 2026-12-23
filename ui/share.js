// Shared builds: a small client for the database functions in supabase/schema.sql.
import { SHARE } from '../config.js';

export const enabled = Boolean(SHARE.url);

async function call(fn, args = {}, keepalive = false) {
  let res;
  try {
    res = await fetch(`${SHARE.url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: SHARE.key },
      body: JSON.stringify(args),
      keepalive,
    });
  } catch {
    throw new Error('Could not reach the build list. Check your connection.');
  }
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* an error page */ }
  if (!res.ok) throw new Error(/^[A-Z][\w ,.'-]+$/.test(body?.message ?? '') ? body.message : 'The build list did not answer. Try again.');
  return body;
}

export const listBuilds = () => call('list_builds');
export const getBuild = name => call('get_build', { p_name: name });
export const createBuild = (name, secret, data) => call('create_build', { p_name: name, p_secret: secret, p_data: data });
export const checkSecret = (name, secret) => call('check_secret', { p_name: name, p_secret: secret });
export const saveBuild = (name, secret, data, last) => call('save_build', { p_name: name, p_secret: secret, p_data: data }, last);
export const changeBuild = (name, secret, newName, newSecret) => call('change_build', { p_name: name, p_secret: secret, p_new_name: newName, p_new_secret: newSecret });
export const removeBuild = (name, secret) => call('remove_build', { p_name: name, p_secret: secret });
