/**
 * Analytics API router
 * Provides delivery and truck statistics for dashboard analytics.
 * All queries use Prisma client (no raw SQL).
 */
const express = require('express');
const router = express.Router();
const prisma = require('../prismaClient');

// GET /api/analytics
// Returns: totals by status, total volume, truck utilization, trucks in delivery, deliveries per day
router.get('/', async (req, res) => {
  try {
    // 1. Totals by status (e.g., scheduled, completed)
    const deliveries = await prisma.delivery.findMany({ select: { status: true } });
    const totalsByStatus = deliveries.reduce((acc, d) => {
      acc[d.status] = (acc[d.status] || 0) + 1;
      return acc;
    }, {});
    const totalsByStatusArr = Object.entries(totalsByStatus).map(([status, count]) => ({ status, count }));

    // 2. Total volume of all deliveries
    const allVolumes = await prisma.delivery.aggregate({ _sum: { volume_m3: true } });
    const totalVolume = allVolumes._sum.volume_m3 || 0;

    // 3. Truck utilization: deliveries per truck (last 30 days)
    const sinceDate = new Date();
    sinceDate.setDate(sinceDate.getDate() - 30);
    const trucks = await prisma.truck.findMany({
      select: {
        truck_id: true,
        plateNumber: true,
        capacity_m3: true,
        deliveries: {
          where: { created_at: { gte: sinceDate } },
          select: { delivery_id: true, status: true },
        },
      },
    });
    const truckUtil = trucks
      .map(t => ({
        truck_id: t.truck_id,
        plateNumber: t.plateNumber,
        capacity_m3: t.capacity_m3,
        deliveries_count: t.deliveries.length,
      }))
      .sort((a, b) => b.deliveries_count - a.deliveries_count)
      .slice(0, 20);

    // 4. Trucks in delivery: unique trucks assigned to at least one delivery with status not 'completed'
    const trucksInDelivery = trucks.filter(t => t.deliveries.some(d => d.status && d.status !== 'completed')).length;

    // 5. Deliveries per day (last 7 days)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const deliveries7 = await prisma.delivery.findMany({
      where: { created_at: { gte: sevenDaysAgo } },
      select: { created_at: true },
    });
    const deliveriesPerDayMap = {};
    deliveries7.forEach(d => {
      const day = d.created_at.toISOString().slice(0, 10);
      deliveriesPerDayMap[day] = (deliveriesPerDayMap[day] || 0) + 1;
    });
    const deliveriesPerDay = Object.entries(deliveriesPerDayMap)
      .map(([day, count]) => ({ day, count }))
      .sort((a, b) => a.day.localeCompare(b.day));

    // 6. Total deliveries (for frontend convenience)
    const totalDeliveries = totalsByStatusArr.reduce((sum, s) => sum + Number(s.count), 0);

    // Return all analytics data as JSON
    res.json({
      totalsByStatus: totalsByStatusArr,
      totalDeliveries,
      totalVolume,
      truckUtil,
      trucksInDelivery,
      deliveriesPerDay
    });
  } catch (err) {
    console.error('Analytics error:', err);
    res.status(500).json({ error: 'Failed to compute analytics' });
  }
});

module.exports = router;