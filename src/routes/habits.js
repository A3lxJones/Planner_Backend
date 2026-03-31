const express = require('express');
const { body, validationResult } = require('express-validator');
const prisma = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// List habits
router.get('/', async (req, res) => {
    const habits = await prisma.habit.findMany({
        where: { userId: req.userId },
        include: { category: { select: { id: true, name: true, color: true } } },
        orderBy: { createdAt: 'asc' },
    });
    res.json(habits);
});

// Get habit with recent logs
router.get('/:id', async (req, res) => {
    const habit = await prisma.habit.findFirst({
        where: { id: req.params.id, userId: req.userId },
        include: {
            category: true,
            logs: {
                orderBy: { date: 'desc' },
                take: 30,
            },
        },
    });
    if (!habit) return res.status(404).json({ error: 'Habit not found' });
    res.json(habit);
});

// Create habit
router.post(
    '/',
    [body('name').trim().notEmpty()],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { name, recurrenceRule, categoryId } = req.body;
        const habit = await prisma.habit.create({
            data: {
                userId: req.userId,
                name,
                recurrenceRule: recurrenceRule || 'daily',
                categoryId,
            },
            include: { category: { select: { id: true, name: true, color: true } } },
        });
        res.status(201).json(habit);
    }
);

// Update habit
router.put('/:id', async (req, res) => {
    const existing = await prisma.habit.findFirst({
        where: { id: req.params.id, userId: req.userId },
    });
    if (!existing) return res.status(404).json({ error: 'Habit not found' });

    const { name, recurrenceRule, categoryId, isActive } = req.body;
    const habit = await prisma.habit.update({
        where: { id: req.params.id },
        data: {
            ...(name !== undefined && { name }),
            ...(recurrenceRule !== undefined && { recurrenceRule }),
            ...(categoryId !== undefined && { categoryId }),
            ...(isActive !== undefined && { isActive }),
        },
        include: { category: { select: { id: true, name: true, color: true } } },
    });
    res.json(habit);
});

// Delete habit
router.delete('/:id', async (req, res) => {
    const existing = await prisma.habit.findFirst({
        where: { id: req.params.id, userId: req.userId },
    });
    if (!existing) return res.status(404).json({ error: 'Habit not found' });

    await prisma.habit.delete({ where: { id: req.params.id } });
    res.json({ message: 'Habit deleted' });
});

// ── Habit Logs ──────────────────────────────────────────

// Log habit completion for a date
router.post('/:id/log', async (req, res) => {
    const habit = await prisma.habit.findFirst({
        where: { id: req.params.id, userId: req.userId },
    });
    if (!habit) return res.status(404).json({ error: 'Habit not found' });

    const { date, completed = true, note } = req.body;
    const logDate = date ? new Date(date) : new Date();
    // Normalize to date only
    logDate.setUTCHours(0, 0, 0, 0);

    const log = await prisma.habitLog.upsert({
        where: { habitId_date: { habitId: habit.id, date: logDate } },
        update: { completed, note },
        create: {
            habitId: habit.id,
            userId: req.userId,
            date: logDate,
            completed,
            note,
        },
    });

    // Update streak
    if (completed) {
        const streak = await calculateStreak(habit.id);
        await prisma.habit.update({ where: { id: habit.id }, data: { streak } });
    }

    res.json(log);
});

// Get logs for a date range
router.get('/:id/logs', async (req, res) => {
    const { from, to } = req.query;

    const habit = await prisma.habit.findFirst({
        where: { id: req.params.id, userId: req.userId },
    });
    if (!habit) return res.status(404).json({ error: 'Habit not found' });

    const where = { habitId: habit.id };
    if (from || to) {
        where.date = {};
        if (from) where.date.gte = new Date(from);
        if (to) where.date.lte = new Date(to);
    }

    const logs = await prisma.habitLog.findMany({
        where,
        orderBy: { date: 'desc' },
    });
    res.json(logs);
});

async function calculateStreak(habitId) {
    const logs = await prisma.habitLog.findMany({
        where: { habitId, completed: true },
        orderBy: { date: 'desc' },
        take: 365,
    });

    let streak = 0;
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    for (let i = 0; i < logs.length; i++) {
        const expected = new Date(today);
        expected.setDate(expected.getDate() - i);
        expected.setUTCHours(0, 0, 0, 0);

        const logDate = new Date(logs[i].date);
        logDate.setUTCHours(0, 0, 0, 0);

        if (logDate.getTime() === expected.getTime()) {
            streak++;
        } else {
            break;
        }
    }
    return streak;
}

module.exports = router;
