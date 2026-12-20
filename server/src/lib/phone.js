// DineMitra: store Indian mobile numbers one way ("9876543210") however they were typed
// ("+91 98765 43210", "098765-43210", ...), so stamp cards and customer lookups match
// and the phone index can be used. Anything that isn't an Indian number is kept as typed.
function normalizePhone(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return s;
  const d = s.replace(/\D/g, '');
  if (d.length === 10) return d;
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return s;
}
module.exports = { normalizePhone };
