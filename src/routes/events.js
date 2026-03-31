const express = require('express');
const { body, validationResult } = require('express-validator');
const prisma = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// List events (with date range filter)
router.get('/', async (req, res) => {
    const { from, to, type, categoryId } = req.query;

    const where = { userId: req.userId };
    if (type) where.type = type;
    if (categoryId) where.categoryId = categoryId;
    if (from || to) {
        where.startAt = {};
        if (from) {
            // Support date-only strings (YYYY-MM-DD) by treating as start of day
            const fromDate = from.includes('T') ? new Date(from) : new Date(from + 'T00:00:00');
            where.startAt.gte = fromDate;
        }
        if (to) {
            // Support date-only strings (YYYY-MM-DD) by treating as end of day
            const toDate = to.includes('T') ? new Date(to) : new Date(to + 'T23:59:59.999');
            where.startAt.lte = toDate;
        }
    }

    const events = await prisma.event.findMany({
        where,
        include: { category: { select: { id: true, name: true, color: true } } },
        orderBy: { startAt: 'asc' },
    });
    res.json(events);
});

// Get single event
router.get('/:id', async (req, res) => {
    const event = await prisma.event.findFirst({
        where: { id: req.params.id, userId: req.userId },
        include: { category: true },
    });
    if (!event) return res.status(404).json({ error: 'Event not found' });
    res.json(event);
});

// Create event
router.post(
    '/',
    [
        body('title').trim().notEmpty(),
        body('startAt').isISO8601(),
        body('type').optional().isIn(['APPOINTMENT', 'MEETING', 'REMINDER', 'DEADLINE', 'PERSONAL']),
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { title, description, startAt, endAt, allDay, type, categoryId, recurrence } = req.body;
        const event = await prisma.event.create({
            data: {
                userId: req.userId,
                title,
                description,
                startAt: new Date(startAt),
                endAt: endAt ? new Date(endAt) : null,
                allDay: allDay || false,
                type,
                categoryId,
                recurrence,
            },
            include: { category: { select: { id: true, name: true, color: true } } },
        });
        res.status(201).json(event);
    }
);

// Update event
router.put('/:id', async (req, res) => {
    const existing = await prisma.event.findFirst({
        where: { id: req.params.id, userId: req.userId },
    });
    if (!existing) return res.status(404).json({ error: 'Event not found' });

    const { title, description, startAt, endAt, allDay, type, categoryId, recurrence } = req.body;
    const event = await prisma.event.update({
        where: { id: req.params.id },
        data: {
            ...(title !== undefined && { title }),
            ...(description !== undefined && { description }),
            ...(startAt !== undefined && { startAt: new Date(startAt) }),
            ...(endAt !== undefined && { endAt: endAt ? new Date(endAt) : null }),
            ...(allDay !== undefined && { allDay }),
            ...(type !== undefined && { type }),
            ...(categoryId !== undefined && { categoryId }),
            ...(recurrence !== undefined && { recurrence }),
        },
        include: { category: { select: { id: true, name: true, color: true } } },
    });
    res.json(event);
});

// Delete event
router.delete('/:id', async (req, res) => {
    const existing = await prisma.event.findFirst({
        where: { id: req.params.id, userId: req.userId },
    });
    if (!existing) return res.status(404).json({ error: 'Event not found' });

    await prisma.event.delete({ where: { id: req.params.id } });
    res.json({ message: 'Event deleted' });
});

module.exports = router;
