import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getDashboardData, getRecentActivities, getReportsData } from '../services/analyticsService.js';
import { sendCsvResponse } from '../utils/csv.js';

const router = express.Router();

// GET /api/dashboard?range=6m|30d|ytd
router.get('/dashboard', requireAuth, async (req, res, next) => {
  try {
    const payload = await getDashboardData({
      workspaceId: req.user.workspaceId,
      timezone: req.user.workspace?.timezone,
      range: req.query.range,
    });
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

// GET /api/activities
router.get('/activities', requireAuth, async (req, res, next) => {
  try {
    const payload = await getRecentActivities({
      workspaceId: req.user.workspaceId,
    });
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

// GET /api/reports/export?range=6m|30d|ytd
router.get('/reports/export', requireAuth, async (req, res, next) => {
  try {
    const payload = await getReportsData({
      workspaceId: req.user.workspaceId,
      timezone: req.user.workspace?.timezone,
      range: req.query.range,
    });

    const rows = payload.monthlyPerformance.map((m) => ({
      month: m.fullLabel,
      newLeads: m.newLeads,
      convertedLeads: m.convertedLeads,
      conversionRate: m.newLeads > 0 ? Number(((m.convertedLeads / m.newLeads) * 100).toFixed(1)) : 0,
      totalDeals: m.totalDeals || 0,
      wonDeals: m.wonDeals || 0,
      revenue: m.revenue,
    }));

    rows.push({
      month: `TOTAL (${payload.startDate} to ${payload.endDate})`,
      newLeads: payload.summary.totalLeads,
      convertedLeads: payload.summary.convertedLeads,
      conversionRate: payload.summary.conversionRate,
      totalDeals: payload.dealSummary.totalDeals,
      wonDeals: payload.dealSummary.wonDeals,
      revenue: payload.summary.totalRevenue,
    });

    return sendCsvResponse(res, {
      filename: `smartflow-reports-${payload.range}.csv`,
      headers: [
        { key: 'month', label: 'Period' },
        { key: 'newLeads', label: 'New Leads' },
        { key: 'convertedLeads', label: 'Converted Leads' },
        { key: 'conversionRate', label: 'Conversion Rate (%)' },
        { key: 'totalDeals', label: 'Deals Created' },
        { key: 'wonDeals', label: 'Won Deals' },
        { key: 'revenue', label: 'Closed-Won Revenue' },
      ],
      rows,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/reports?range=6m|30d|ytd
router.get('/reports', requireAuth, async (req, res, next) => {
  try {
    const payload = await getReportsData({
      workspaceId: req.user.workspaceId,
      timezone: req.user.workspace?.timezone,
      range: req.query.range,
    });
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

export default router;
