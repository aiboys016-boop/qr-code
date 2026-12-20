// DineMitra addition: guest "service requests" from the table QR menu —
// Call waiter / Water / Bill. Guests post them (public); staff see and clear them.
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { z } = require('zod');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const TABLES_FILE = path.join(DATA_DIR, 'tables.json');
const STORE_FILE = path.join(DATA_DIR, 'service_requests.json');
const DEFAULT_TABLES = ['Table 1', 'Table 2', 'Table 3', 'Table 4', 'Table 5', 'Table 6', 'Table 7', 'Table 8'];
const TYPES = ['WAITER', 'WATER', 'BILL'];
const COOLDOWN_MS = 45 * 1000; // same table + same request: once per 45s
const KEEP_MS = 12 * 60 * 60 * 1000; // forget handled requests after 12h

function tables() {
  try {
    const t = JSON.parse(fs.readFileSync(TABLES_FILE, 'utf8'));
    if (Array.isArray(t) && t.length) return t;
  } catch { /* fall through */ }
  return DEFAULT_TABLES;
}

let requests = [];
try { requests = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')) || []; } catch { requests = []; }
function persist() {
  const cutoff = Date.now() - KEEP_MS;
  requests = requests.filter((r) => !r.doneAt || r.doneAt > cutoff).slice(-500);
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STORE_FILE, JSON.stringify(requests), 'utf8');
  } catch (e) { console.error('service_requests persist failed:', e.message); }
}

const createSchema = z.object({
  table: z.string().trim().min(1).max(50),
  type: z.enum(TYPES),
  note: z.string().trim().max(120).optional().default('').transform((s) => s.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]+/g, ' ').trim()),
});

// POST /api/service/request — public, from the guest's phone
router.post('/request', (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid request' });
  const { table, type, note } = parsed.data;
  if (!tables().includes(table)) return res.status(404).json({ error: 'Unknown table' });

  const now = Date.now();
  const open = requests.find((r) => r.table === table && r.type === type && !r.doneAt);
  if (open) {
    if (now - open.lastAt < COOLDOWN_MS) {
      return res.json({ ok: true, id: open.id, repeated: true, waitSeconds: Math.ceil((COOLDOWN_MS - (now - open.lastAt)) / 1000) });
    }
    open.lastAt = now;
    open.count += 1;
    persist();
    return res.json({ ok: true, id: open.id, repeated: true });
  }
  const r = { id: crypto.randomUUID(), table, type, note, createdAt: now, lastAt: now, count: 1, doneAt: null };
  requests.push(r);
  persist();
  res.status(201).json({ ok: true, id: r.id });
});

// GET /api/service/request/:id — public status check for the guest ("Coming!")
router.get('/request/:id', (req, res) => {
  const r = requests.find((x) => x.id === req.params.id);
  if (!r) return res.status(404).json({ error: 'Not found' });
  res.json({ id: r.id, type: r.type, table: r.table, done: Boolean(r.doneAt) });
});

// GET /api/service/requests — staff: open requests, oldest first
router.get('/requests', requireAuth, (req, res) => {
  res.json({ requests: requests.filter((r) => !r.doneAt).sort((a, b) => a.createdAt - b.createdAt) });
});

// POST /api/service/requests/:id/done — staff marks handled
router.post('/requests/:id/done', requireAuth, (req, res) => {
  const r = requests.find((x) => x.id === req.params.id);
  if (!r) return res.status(404).json({ error: 'Not found' });
  if (!r.doneAt) { r.doneAt = Date.now(); r.doneBy = req.user?.name || null; persist(); }
  res.json({ ok: true });
});

module.exports = router;
