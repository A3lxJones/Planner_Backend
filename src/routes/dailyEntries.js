const express = require('express');
const { body, validationResult } = require('express-validator');
const prisma = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// Get entry for a date
router.get('/:date', async (req, res) => {
    const entry = await prisma.dailyEntry.findUnique({
        where: {
            userId_date: { userId: req.userId, date: new Date(req.params.date) },
        },
    });
    res.json(entry || null);
});

// List entries for a date range
router.get('/', async (req, res) => {
    const { from, to } = req.query;
    const where = { userId: req.userId };

    if (from || to) {
        where.date = {};
        if (from) where.date.gte = new Date(from);
        if (to) where.date.lte = new Date(to);
    }

    const entries = await prisma.dailyEntry.findMany({
        where,
        orderBy: { date: 'desc' },
    });
    res.json(entries);
});

// Create or update entry for a date
router.put(
    '/:date',
    [
        body('mood').optional().isInt({ min: 1, max: 5 }),
        body('energy').optional().isInt({ min: 1, max: 5 }),
        body('focus').optional().isInt({ min: 1, max: 5 }),
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { mood, energy, focus, reflection } = req.body;
        const date = new Date(req.params.date);

        const entry = await prisma.dailyEntry.upsert({
            where: { userId_date: { userId: req.userId, date } },
            update: {
                ...(mood !== undefined && { mood }),
                ...(energy !== undefined && { energy }),
                ...(focus !== undefined && { focus }),
                ...(reflection !== undefined && { reflection }),
            },
            create: {
                userId: req.userId,
                date,
                mood,
                energy,
                focus,
                reflection,
            },
        });
        res.json(entry);
    }
);

module.exports = router;
