const express = require('express');
const { body, validationResult } = require('express-validator');
const prisma = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// List categories
router.get('/', async (req, res) => {
    const categories = await prisma.category.findMany({
        where: { userId: req.userId },
        orderBy: { sortOrder: 'asc' },
    });
    res.json(categories);
});

// Create category
router.post(
    '/',
    [body('name').trim().notEmpty()],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { name, color, icon } = req.body;
        const count = await prisma.category.count({ where: { userId: req.userId } });

        const category = await prisma.category.create({
            data: {
                userId: req.userId,
                name,
                color: color || '#6366f1',
                icon: icon || 'folder',
                sortOrder: count,
            },
        });
        res.status(201).json(category);
    }
);

// Update category
router.put('/:id', async (req, res) => {
    const existing = await prisma.category.findFirst({
        where: { id: req.params.id, userId: req.userId },
    });
    if (!existing) return res.status(404).json({ error: 'Category not found' });

    const { name, color, icon, sortOrder } = req.body;
    const category = await prisma.category.update({
        where: { id: req.params.id },
        data: {
            ...(name !== undefined && { name }),
            ...(color !== undefined && { color }),
            ...(icon !== undefined && { icon }),
            ...(sortOrder !== undefined && { sortOrder }),
        },
    });
    res.json(category);
});

// Delete category
router.delete('/:id', async (req, res) => {
    const existing = await prisma.category.findFirst({
        where: { id: req.params.id, userId: req.userId },
    });
    if (!existing) return res.status(404).json({ error: 'Category not found' });

    await prisma.category.delete({ where: { id: req.params.id } });
    res.json({ message: 'Category deleted' });
});

module.exports = router;
