// DineMitra owner side: private guest feedback + stamp cards.
const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { requireAuth } = require('../middleware/auth');
const stamps = require('../lib/stamps');

const router = express.Router();
router.use(requireAuth);

// GET /api/guests/feedback — latest notes, newest first
router.get('/feedback', async (req, res) => {
  const [items, unseen, agg] = await Promise.all([
    prisma.guestFeedback.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }),
    prisma.guestFeedback.count({ where: { seen: false } }),
    prisma.guestFeedback.aggregate({ _avg: { rating: true }, _count: { _all: true } }),
  ]);
  res.json({ items, unseen, average: agg._avg.rating ? Math.round(agg._avg.rating * 10) / 10 : null, total: agg._count._all });
});

// POST /api/guests/feedback/seen — mark everything read
router.post('/feedback/seen', async (req, res) => {
  const r = await prisma.guestFeedback.updateMany({ where: { seen: false }, data: { seen: true } });
  res.json({ updated: r.count });
});

// GET /api/guests/stamps — every guest's card
router.get('/stamps', async (req, res) => {
  res.json(await stamps.allCards());
});

// POST /api/guests/stamps/redeem { phone } — staff hands over the reward
router.post('/stamps/redeem', async (req, res) => {
  const parsed = z.object({ phone: z.string().trim().min(10).max(20) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Phone number required' });
  const phone = stamps.cleanPhone(parsed.data.phone);
  const settings = await prisma.shopSettings.findFirst();
  // Check + write in ONE transaction (SQLite serialises them), so a double tap or two tills
  // can never hand over the same reward twice.
  const out = await prisma.$transaction(async (tx) => {
    const card = await stamps.cardForPhone(phone, settings, tx);
    if (!card) return { status: 400, body: { error: 'Stamp card is switched off' } };
    if (!card.rewardReady) return { status: 409, body: { error: `Only ${card.stamps} of ${card.needed} stamps — reward not ready yet` } };
    await tx.stampRedemption.create({ data: { phone, reward: card.reward } });
    return { status: 200, body: { card: await stamps.cardForPhone(phone, settings, tx) } };
  });
  res.status(out.status).json(out.body);
});

module.exports = router;
