const express = require('express');
const { body, validationResult } = require('express-validator');
const prisma = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// List goals (optionally filter by month)
router.get('/', async (req, res) => {
    const { month } = req.query;
    const where = { userId: req.userId };
    if (month) where.month = month;

    const goals = await prisma.monthlyGoal.findMany({
        where,
        include: { category: { select: { id: true, name: true, color: true } } },
        orderBy: [{ month: 'desc' }, { createdAt: 'asc' }],
    });
    res.json(goals);
});

// Get single goal
router.get('/:id', async (req, res) => {
    const goal = await prisma.monthlyGoal.findFirst({
        where: { id: req.params.id, userId: req.userId },
        include: { category: true },
    });
    if (!goal) return res.status(404).json({ error: 'Goal not found' });
    res.json(goal);
});

// Create goal
router.post(
    '/',
    [
        body('month').matches(/^\d{4}-\d{2}$/).withMessage('Month must be YYYY-MM format'),
        body('objective').trim().notEmpty(),
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { month, objective, categoryId, notes } = req.body;
        const goal = await prisma.monthlyGoal.create({
            data: {
                userId: req.userId,
                month,
                objective,
                categoryId,
                notes,
            },
            include: { category: { select: { id: true, name: true, color: true } } },
        });
        res.status(201).json(goal);
    }
);

// Update goal
router.put('/:id', async (req, res) => {
    const existing = await prisma.monthlyGoal.findFirst({
        where: { id: req.params.id, userId: req.userId },
    });
    if (!existing) return res.status(404).json({ error: 'Goal not found' });

    const { objective, progress, categoryId, notes } = req.body;
    const goal = await prisma.monthlyGoal.update({
        where: { id: req.params.id },
        data: {
            ...(objective !== undefined && { objective }),
            ...(progress !== undefined && { progress }),
            ...(categoryId !== undefined && { categoryId }),
            ...(notes !== undefined && { notes }),
        },
        include: { category: { select: { id: true, name: true, color: true } } },
    });
    res.json(goal);
});

// Delete goal
router.delete('/:id', async (req, res) => {
    const existing = await prisma.monthlyGoal.findFirst({
        where: { id: req.params.id, userId: req.userId },
    });
    if (!existing) return res.status(404).json({ error: 'Goal not found' });

    await prisma.monthlyGoal.delete({ where: { id: req.params.id } });
    res.json({ message: 'Goal deleted' });
});

module.exports = router;
