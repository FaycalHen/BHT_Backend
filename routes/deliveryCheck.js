/**
 * Delivery Feasibility Check API router
 * Checks if a delivery can be scheduled at a given date/time with the requested volume.
 * Considers truck/driver availability and batching logic.
 */

const express = require('express');
const router = express.Router();
const prisma = require('../prismaClient');
const { parseISO, startOfHour, endOfHour } = require('date-fns');

// POST /api/deliveries/check
// Body: { date, time, volume }
// Returns: { feasible: true/false, reason?: string, trucksAvailable, tripsNeeded, tripsPerTruck }
router.post('/check', async (req, res) => {
  const { date, time, volume } = req.body;
  if (!date || !time || !volume) {
    return res.status(400).json({ feasible: false, reason: 'Missing required fields.' });
  }
  // Combine date and time into a Date object
  const scheduledDateTime = parseISO(`${date}T${time}`);

  // --- Batching logic ---
  // 1. Get total number of trucks/drivers
  const totalTrucks = await prisma.driver.count();
  const TRUCK_CAPACITY = 20; // m3 per truck per trip

  // 2. Count how many trucks are busy at this hour
  const deliveriesAtTime = await prisma.delivery.findMany({
    where: {
      scheduled_at: {
        gte: startOfHour(scheduledDateTime),
        lte: endOfHour(scheduledDateTime),
      },
    },
    select: { volume_m3: true },
  });

  // Each delivery at this hour may use multiple trucks (if > TRUCK_CAPACITY)
  let trucksBusy = 0;
  for (const d of deliveriesAtTime) {
    trucksBusy += Math.ceil(d.volume_m3 / TRUCK_CAPACITY);
  }
  const trucksAvailable = totalTrucks - trucksBusy;

  // 3. Calculate how many trips/trucks needed for this delivery
  const tripsNeeded = Math.ceil(volume / TRUCK_CAPACITY);
  if (trucksAvailable <= 0) {
    return res.json({ feasible: false, reason: 'All trucks are busy at this time.' });
  }

  // 4. If enough trucks, all go at once; else, some trucks do multiple trips
  let tripsPerTruck = 1;
  if (trucksAvailable < tripsNeeded) {
    tripsPerTruck = Math.ceil(tripsNeeded / trucksAvailable);
  }

  // 5. If you want to return cost/time adjustment info, you can add it here
  // (e.g., estimated total time = base time * tripsPerTruck)

  // 6. If all checks pass
  return res.json({ feasible: true, trucksAvailable, tripsNeeded, tripsPerTruck });
});

module.exports = router;
