const express = require('express');
const prisma = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// Dashboard summary – aggregated data for the main dashboard
router.get('/summary', async (req, res) => {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const currentMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;

    // Fetch week start (Monday)
    const weekStart = new Date(today);
    weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));

    const [
        todayTasks,
        overdueTasks,
        weekTasks,
        activeHabits,
        todayHabitLogs,
        monthlyGoals,
        todayEntry,
        upcomingEvents,
    ] = await Promise.all([
        // Today's tasks
        prisma.task.findMany({
            where: { userId: req.userId, dueDate: today, status: { not: 'CANCELLED' } },
            include: { category: { select: { id: true, name: true, color: true } } },
            orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
        }),
        // Overdue tasks
        prisma.task.count({
            where: { userId: req.userId, dueDate: { lt: today }, status: { in: ['TODO', 'IN_PROGRESS'] } },
        }),
        // Week task completion stats
        prisma.task.groupBy({
            by: ['status'],
            where: { userId: req.userId, dueDate: { gte: weekStart, lte: today } },
            _count: true,
        }),
        // Active habits
        prisma.habit.findMany({
            where: { userId: req.userId, isActive: true },
            include: { category: { select: { id: true, name: true, color: true } } },
            orderBy: { createdAt: 'asc' },
        }),
        // Today's habit logs
        prisma.habitLog.findMany({
            where: { userId: req.userId, date: today },
        }),
        // Current month goals
        prisma.monthlyGoal.findMany({
            where: { userId: req.userId, month: currentMonth },
            include: { category: { select: { id: true, name: true, color: true } } },
        }),
        // Today's daily entry
        prisma.dailyEntry.findUnique({
            where: { userId_date: { userId: req.userId, date: today } },
        }),
        // Upcoming events (next 7 days)
        prisma.event.findMany({
            where: {
                userId: req.userId,
                startAt: {
                    gte: today,
                    lte: new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000),
                },
            },
            include: { category: { select: { id: true, name: true, color: true } } },
            orderBy: { startAt: 'asc' },
            take: 10,
        }),
    ]);

    // Map habit completion for today
    const habitLogMap = new Map(todayHabitLogs.map((l) => [l.habitId, l.completed]));
    const habitsWithStatus = activeHabits.map((h) => ({
        ...h,
        completedToday: habitLogMap.get(h.id) || false,
    }));

    // Week completion stats
    const weekStats = { total: 0, done: 0 };
    weekTasks.forEach((g) => {
        weekStats.total += g._count;
        if (g.status === 'DONE') weekStats.done += g._count;
    });

    res.json({
        todayTasks,
        overdueTasks,
        weekStats,
        habits: habitsWithStatus,
        monthlyGoals,
        todayEntry,
        upcomingEvents,
    });
});

// Dashboard widgets config
router.get('/widgets', async (req, res) => {
    const widgets = await prisma.dashboardWidget.findMany({
        where: { userId: req.userId },
        orderBy: { position: 'asc' },
    });
    res.json(widgets);
});

// Update widget config
router.put('/widgets/:id', async (req, res) => {
    const existing = await prisma.dashboardWidget.findFirst({
        where: { id: req.params.id, userId: req.userId },
    });
    if (!existing) return res.status(404).json({ error: 'Widget not found' });

    const { position, visible, config } = req.body;
    const widget = await prisma.dashboardWidget.update({
        where: { id: req.params.id },
        data: {
            ...(position !== undefined && { position }),
            ...(visible !== undefined && { visible }),
            ...(config !== undefined && { config }),
        },
    });
    res.json(widget);
});

// Analytics endpoint - mood/energy/focus trends
router.get('/analytics', async (req, res) => {
    const { days = 30 } = req.query;
    const since = new Date();
    since.setDate(since.getDate() - Number(days));
    since.setUTCHours(0, 0, 0, 0);

    const [entries, habitStats, taskStats] = await Promise.all([
        // Daily entries for mood/energy trend
        prisma.dailyEntry.findMany({
            where: { userId: req.userId, date: { gte: since } },
            orderBy: { date: 'asc' },
        }),
        // Habit completion rate
        prisma.habitLog.groupBy({
            by: ['completed'],
            where: { userId: req.userId, date: { gte: since } },
            _count: true,
        }),
        // Task completion by category
        prisma.task.groupBy({
            by: ['status'],
            where: { userId: req.userId, createdAt: { gte: since } },
            _count: true,
        }),
    ]);

    const habitTotal = habitStats.reduce((sum, g) => sum + g._count, 0);
    const habitCompleted = habitStats.find((g) => g.completed)?._count || 0;

    res.json({
        moodTrend: entries.map((e) => ({ date: e.date, mood: e.mood, energy: e.energy, focus: e.focus })),
        habitCompletionRate: habitTotal > 0 ? Math.round((habitCompleted / habitTotal) * 100) : 0,
        taskBreakdown: taskStats.map((g) => ({ status: g.status, count: g._count })),
    });
});

module.exports = router;
