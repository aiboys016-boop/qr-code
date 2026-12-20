// DineMitra: tiny in-memory cache for the public menu payload (see routes/public.js).
// Cleared whenever the owner changes dishes or settings, so edits show up at once.
let entry = { body: null, at: 0 };
const TTL = () => Number(process.env.MENU_CACHE_MS ?? 5000);
module.exports = {
  get() { return entry.body && Date.now() - entry.at < TTL() ? entry.body : null; },
  set(body) { entry = { body, at: Date.now() }; },
  clear() { entry = { body: null, at: 0 }; },
};
