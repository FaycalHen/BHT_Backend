// Deliveries API for scheduling and assigning trucks/drivers
const express = require('express');
const router = express.Router();
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// Get all deliveries (optionally filter by status)
router.get('/', async (req, res) => {
  try {
    const deliveries = await prisma.delivery.findMany({
      include: {
        customer: true,
        driver: true,
        routes: true,
      },
      orderBy: { created_at: 'desc' },
    });
    res.json(deliveries);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch deliveries.' });
  }
});

// Create a new delivery and assign trucks/drivers
router.post('/', async (req, res) => {
  const { customer_id, volume_m3, scheduled_at, assigned_driver_id, truck_ids, cost, status } = req.body;
  try {
    // --- Calculate timing fields ---
    // For demo: batching_time = 10 min per 5m3, filling_time = 5 min per truck, travel_time = 30 min (replace with OSM API)
  const batching_time_min = Math.ceil((volume_m3 / 5) * 10); // e.g. 10 min per 5m3
  const filling_time_min = (truck_ids && truck_ids.length) ? truck_ids.length * 5 : 0; // 5 min per truck
  const travel_time_min = 30; // TODO: Replace with OSM route API
  const sched = scheduled_at ? new Date(scheduled_at) : new Date(); // scheduled_at is arrival time at site
  // Work backwards:
  // Departure = scheduled_at - travel_time
  const departure_time = new Date(sched.getTime() - travel_time_min * 60000);
  // Batching/filling must finish before departure
  // Batching start = departure_time - (batching + filling)
  // (Not stored, but could be useful)
  // Estimated delivery time = scheduled_at
  const estimated_delivery_time = sched;
  // Estimated return = scheduled_at + travel_time
  const estimated_return_time = new Date(sched.getTime() + travel_time_min * 60000);

    // Create delivery
    const delivery = await prisma.delivery.create({
      data: {
        customer_id,
        volume_m3,
        scheduled_at: sched,
        assigned_driver_id,
        cost,
        status: status || 'scheduled',
        departure_time,
        estimated_delivery_time,
        estimated_return_time,
        batching_time_min,
        filling_time_min,
      },
    });
    // Assign trucks (future: support many-to-many if needed)
    if (truck_ids && truck_ids.length > 0) {
      await Promise.all(truck_ids.map(async (truck_id) => {
        await prisma.truck.update({
          where: { truck_id },
          data: { status: 'in_delivery' },
        });
      }));
    }
    // Assign driver (set status if needed)
    if (assigned_driver_id) {
      await prisma.driver.update({
        where: { driver_id: assigned_driver_id },
        data: { assigned_delivery_id: delivery.delivery_id },
      });
    }
    res.status(201).json(delivery);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create delivery.' });
  }
});

// Update delivery status (e.g., mark as completed, update truck/driver status)
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  try {
    const delivery = await prisma.delivery.update({
      where: { delivery_id: parseInt(id, 10) },
      data: { status },
    });
    res.json(delivery);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update delivery.' });
  }
});

module.exports = router;
