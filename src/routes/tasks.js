const express = require('express');
const { body, query, validationResult } = require('express-validator');
const prisma = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// List tasks (with optional filters)
router.get('/', async (req, res) => {
    const { status, priority, categoryId, dueDate, page = 1, limit = 50 } = req.query;

    const where = { userId: req.userId };
    if (status) where.status = status;
    if (priority) where.priority = priority;
    if (categoryId) where.categoryId = categoryId;
    if (dueDate) where.dueDate = new Date(dueDate);

    const [tasks, total] = await Promise.all([
        prisma.task.findMany({
            where,
            include: { category: { select: { id: true, name: true, color: true } } },
            orderBy: [{ dueDate: 'asc' }, { priority: 'desc' }, { createdAt: 'desc' }],
            skip: (page - 1) * limit,
            take: Number(limit),
        }),
        prisma.task.count({ where }),
    ]);

    res.json({ tasks, total, page: Number(page), limit: Number(limit) });
});

// Get single task
router.get('/:id', async (req, res) => {
    const task = await prisma.task.findFirst({
        where: { id: req.params.id, userId: req.userId },
        include: { category: true },
    });
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json(task);
});

// Create task
router.post(
    '/',
    [
        body('title').trim().notEmpty(),
        body('priority').optional().isIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
        body('status').optional().isIn(['TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED']),
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { title, description, status, priority, dueDate, categoryId, timeBlock } = req.body;

        const task = await prisma.task.create({
            data: {
                userId: req.userId,
                title,
                description,
                status,
                priority,
                dueDate: dueDate ? new Date(dueDate) : null,
                categoryId,
                timeBlock,
            },
            include: { category: { select: { id: true, name: true, color: true } } },
        });

        res.status(201).json(task);
    }
);

// Update task
router.put('/:id', async (req, res) => {
    const existing = await prisma.task.findFirst({
        where: { id: req.params.id, userId: req.userId },
    });
    if (!existing) return res.status(404).json({ error: 'Task not found' });

    const { title, description, status, priority, dueDate, categoryId, timeBlock } = req.body;

    const task = await prisma.task.update({
        where: { id: req.params.id },
        data: {
            ...(title !== undefined && { title }),
            ...(description !== undefined && { description }),
            ...(status !== undefined && { status }),
            ...(priority !== undefined && { priority }),
            ...(dueDate !== undefined && { dueDate: dueDate ? new Date(dueDate) : null }),
            ...(categoryId !== undefined && { categoryId }),
            ...(timeBlock !== undefined && { timeBlock }),
        },
        include: { category: { select: { id: true, name: true, color: true } } },
    });

    res.json(task);
});

// Delete task
router.delete('/:id', async (req, res) => {
    const existing = await prisma.task.findFirst({
        where: { id: req.params.id, userId: req.userId },
    });
    if (!existing) return res.status(404).json({ error: 'Task not found' });

    await prisma.task.delete({ where: { id: req.params.id } });
    res.json({ message: 'Task deleted' });
});

module.exports = router;
