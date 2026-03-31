const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const crypto = require('crypto');
const prisma = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

function generateAccessToken(userId) {
    return jwt.sign({ sub: userId }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    });
}

function generateRefreshToken() {
    return crypto.randomBytes(40).toString('hex');
}

// ── Sign Up ─────────────────────────────────────────────
router.post(
    '/signup',
    [
        body('email').isEmail().normalizeEmail(),
        body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
        body('name').trim().notEmpty(),
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        try {
            const { email, password, name, timezone } = req.body;

            const existing = await prisma.user.findUnique({ where: { email } });
            if (existing) {
                return res.status(409).json({ error: 'Email already registered' });
            }

            const passwordHash = await bcrypt.hash(password, 12);
            const user = await prisma.user.create({
                data: {
                    email,
                    passwordHash,
                    name,
                    timezone: timezone || 'UTC',
                    // Seed default categories
                    categories: {
                        createMany: {
                            data: [
                                { name: 'Work', color: '#3b82f6', icon: 'briefcase', sortOrder: 0 },
                                { name: 'Health', color: '#22c55e', icon: 'heart', sortOrder: 1 },
                                { name: 'Family', color: '#f59e0b', icon: 'users', sortOrder: 2 },
                                { name: 'Finance', color: '#8b5cf6', icon: 'dollar-sign', sortOrder: 3 },
                                { name: 'Learning', color: '#06b6d4', icon: 'book-open', sortOrder: 4 },
                                { name: 'Personal', color: '#ec4899', icon: 'star', sortOrder: 5 },
                            ],
                        },
                    },
                    // Seed default dashboard widgets
                    dashboardWidgets: {
                        createMany: {
                            data: [
                                { widgetType: 'tasks', position: 0 },
                                { widgetType: 'habits', position: 1 },
                                { widgetType: 'calendar', position: 2 },
                                { widgetType: 'mood', position: 3 },
                                { widgetType: 'goals', position: 4 },
                                { widgetType: 'streaks', position: 5 },
                            ],
                        },
                    },
                },
                select: { id: true, email: true, name: true, timezone: true },
            });

            const accessToken = generateAccessToken(user.id);
            const refreshToken = generateRefreshToken();

            await prisma.refreshToken.create({
                data: {
                    token: refreshToken,
                    userId: user.id,
                    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
                },
            });

            res.status(201).json({ user, accessToken, refreshToken });
        } catch (err) {
            console.error('Signup error:', err);
            res.status(500).json({ error: 'Registration failed' });
        }
    }
);

// ── Login ───────────────────────────────────────────────
router.post(
    '/login',
    [
        body('email').isEmail().normalizeEmail(),
        body('password').notEmpty(),
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        try {
            const { email, password } = req.body;

            const user = await prisma.user.findUnique({ where: { email } });
            if (!user) {
                return res.status(401).json({ error: 'Invalid credentials' });
            }

            const valid = await bcrypt.compare(password, user.passwordHash);
            if (!valid) {
                return res.status(401).json({ error: 'Invalid credentials' });
            }

            const accessToken = generateAccessToken(user.id);
            const refreshToken = generateRefreshToken();

            await prisma.refreshToken.create({
                data: {
                    token: refreshToken,
                    userId: user.id,
                    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                },
            });

            res.json({
                user: { id: user.id, email: user.email, name: user.name, timezone: user.timezone },
                accessToken,
                refreshToken,
            });
        } catch (err) {
            console.error('Login error:', err);
            res.status(500).json({ error: 'Login failed' });
        }
    }
);

// ── Refresh Token ───────────────────────────────────────
router.post('/refresh', async (req, res) => {
    const { refreshToken } = req.body;
    if (!refreshToken) {
        return res.status(400).json({ error: 'Refresh token required' });
    }

    try {
        const stored = await prisma.refreshToken.findUnique({
            where: { token: refreshToken },
            include: { user: true },
        });

        if (!stored || stored.expiresAt < new Date()) {
            return res.status(401).json({ error: 'Invalid or expired refresh token' });
        }

        // Rotate refresh token
        await prisma.refreshToken.delete({ where: { id: stored.id } });

        const newAccessToken = generateAccessToken(stored.userId);
        const newRefreshToken = generateRefreshToken();

        await prisma.refreshToken.create({
            data: {
                token: newRefreshToken,
                userId: stored.userId,
                expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            },
        });

        res.json({ accessToken: newAccessToken, refreshToken: newRefreshToken });
    } catch (err) {
        console.error('Refresh error:', err);
        res.status(500).json({ error: 'Token refresh failed' });
    }
});

// ── Logout ──────────────────────────────────────────────
router.post('/logout', authenticate, async (req, res) => {
    const { refreshToken } = req.body;
    if (refreshToken) {
        await prisma.refreshToken.deleteMany({
            where: { token: refreshToken, userId: req.userId },
        });
    }
    res.json({ message: 'Logged out' });
});

// ── Current user ────────────────────────────────────────
router.get('/me', authenticate, async (req, res) => {
    const user = await prisma.user.findUnique({
        where: { id: req.userId },
        select: { id: true, email: true, name: true, timezone: true, createdAt: true },
    });
    res.json(user);
});

module.exports = router;
