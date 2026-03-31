const express = require('express');
const bcrypt = require('bcryptjs');
const { body, validationResult } = require('express-validator');
const prisma = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// Get profile
router.get('/', async (req, res) => {
    const user = await prisma.user.findUnique({
        where: { id: req.userId },
        select: { id: true, email: true, name: true, timezone: true, createdAt: true },
    });
    res.json(user);
});

// Update profile
router.put(
    '/',
    [
        body('name').optional().trim().notEmpty(),
        body('timezone').optional().trim().notEmpty(),
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { name, timezone } = req.body;
        const user = await prisma.user.update({
            where: { id: req.userId },
            data: {
                ...(name !== undefined && { name }),
                ...(timezone !== undefined && { timezone }),
            },
            select: { id: true, email: true, name: true, timezone: true },
        });
        res.json(user);
    }
);

// Change password
router.put(
    '/password',
    [
        body('currentPassword').notEmpty(),
        body('newPassword').isLength({ min: 8 }),
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { currentPassword, newPassword } = req.body;

        const user = await prisma.user.findUnique({ where: { id: req.userId } });
        const valid = await bcrypt.compare(currentPassword, user.passwordHash);
        if (!valid) {
            return res.status(401).json({ error: 'Current password is incorrect' });
        }

        const passwordHash = await bcrypt.hash(newPassword, 12);
        await prisma.user.update({
            where: { id: req.userId },
            data: { passwordHash },
        });

        // Invalidate all refresh tokens
        await prisma.refreshToken.deleteMany({ where: { userId: req.userId } });

        res.json({ message: 'Password changed. Please log in again.' });
    }
);

module.exports = router;
