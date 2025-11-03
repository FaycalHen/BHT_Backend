/**
 * Deliveries API router
 * Handles CRUD operations for deliveries, including truck/driver assignment and timing calculations.
 */
const express = require('express');
const router = express.Router();
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// GET /api/deliveries
// Returns all deliveries, including customer, driver, routes, and trucks
router.get('/', async (req, res) => {
  try {
    console.log('GET /api/deliveries called');
    const deliveries = await prisma.delivery.findMany({
      include: {
        customer: true,
        driver: true,
        routes: true,
        trucks: true,
      },
      orderBy: { created_at: 'desc' },
    });

    // Fetch latest cost parameters for recalculation if needed
    const params = await prisma.$queryRaw`
      SELECT DISTINCT ON (type) * FROM "CostParameter" ORDER BY type, effective_at DESC, id DESC
    `;
    const paramMap = {};
    params.forEach(p => { paramMap[p.type] = p; });
    const concretePricePerM3 = paramMap['concrete'] ? paramMap['concrete'].value : 0;

    // Ensure pricing_details exists for all deliveries
    const deliveriesWithPricing = deliveries.map(d => {
      if (d.pricing_details && d.pricing_details.totalCost !== undefined) return d;
      // Recalculate if missing
      const volume = d.volume_m3 || 0;
      const deliveryPrice = d.cost !== undefined ? Number(d.cost) : 0;
      const concreteTotal = concretePricePerM3 * volume;
      const totalCost = deliveryPrice + concreteTotal;
      const final_price = Number((deliveryPrice * volume).toFixed(2));
      return {
        ...d,
        pricing_details: {
          concretePricePerM3,
          concreteTotal,
          deliveryPrice,
          totalCost,
          usedParameters: paramMap
        }
        , final_price
      };
    });
    res.json(deliveriesWithPricing);
  } catch (err) {
    console.error('GET /api/deliveries error:', err);
    res.status(500).json({ error: 'Failed to fetch deliveries.' });
  }
});

// POST /api/deliveries
// Create a new delivery and assign trucks/drivers
router.post('/', async (req, res) => {
  const { customer_id, customer_name, customer_phone, volume_m3, scheduled_at, assigned_driver_id, truck_ids, cost, status, route_trajectory, chosen_route_id, route_distance_km, route_duration_min, road_quality, route_description, route_link } = req.body;
  // chosen_route_id is optional; we'll accept route_trajectory directly
  try {
    // --- Fetch latest cost parameters ---
    const params = await prisma.$queryRaw`
      SELECT DISTINCT ON (type) * FROM "CostParameter" ORDER BY type, effective_at DESC, id DESC
    `;
    // Convert to object for easy lookup
    const paramMap = {};
    params.forEach(p => { paramMap[p.type] = p; });
    // Example: paramMap['fuel'], paramMap['repair'], paramMap['concrete']

    // --- Ensure we have a customer_id: use provided, lookup by phone, or create a new customer ---
    let customerIdToUse = customer_id || null;
    // try to derive customer coordinates from payload or route trajectory
    let custLat = undefined;
    let custLng = undefined;
    if (req.body.latitude !== undefined && req.body.longitude !== undefined) {
      custLat = Number(req.body.latitude);
      custLng = Number(req.body.longitude);
    } else if (Array.isArray(route_trajectory) && route_trajectory.length > 0) {
      const last = route_trajectory[route_trajectory.length - 1];
      if (Array.isArray(last) && last.length >= 2) {
        custLng = Number(last[0]);
        custLat = Number(last[1]);
      }
    }

    if (!customerIdToUse) {
      // try find by phone if provided
      if (customer_phone) {
        const existing = await prisma.customer.findFirst({ where: { phone: customer_phone } });
        if (existing) {
          customerIdToUse = existing.customer_id;
          console.log('Found existing customer by phone, id=', customerIdToUse);
        }
      }
    }

    if (!customerIdToUse) {
      // create new customer (latitude/longitude are required in schema; default to 0 if unknown)
      const newCustomer = await prisma.customer.create({
        data: {
          name: customer_name || 'Unknown',
          phone: customer_phone || '',
          address: req.body.customer_address || '',
          latitude: typeof custLat === 'number' ? custLat : 0.0,
          longitude: typeof custLng === 'number' ? custLng : 0.0,
        }
      });
      customerIdToUse = newCustomer.customer_id;
      console.log('Created new customer id=', customerIdToUse);
    }

    // --- Calculate pricing ---
    const concretePricePerM3 = paramMap['concrete'] ? paramMap['concrete'].value : 0;
    const deliveryPrice = cost !== undefined ? Number(cost) : 0; // fallback to provided cost if any
    const concreteTotal = concretePricePerM3 * volume_m3;
    const totalCost = deliveryPrice + concreteTotal;

    // --- Calculate timing fields per user rule: minutes_per_m3 * volume
    const minutes_per_m3 = (req.body.minutes_per_m3 !== undefined) ? Number(req.body.minutes_per_m3) : 5;
    const load_minutes = Math.ceil((minutes_per_m3 * (Number(volume_m3) || 0)) || 0);
    // route_duration_min (minutes) provided by route service; fallback to zero if missing
    const routeDurMin = route_duration_min !== undefined ? Number(route_duration_min) : 0;
    const sched = scheduled_at ? new Date(scheduled_at) : new Date(); // scheduled_at is arrival time at site
    // departure_time = scheduled_at minus load_minutes
    const departure_time = new Date(sched.getTime() - load_minutes * 60000);
    const estimated_delivery_time = sched;
    // estimated_return_time = scheduled_at + load_minutes + route_duration_min
    const estimated_return_time = new Date(sched.getTime() + (load_minutes + routeDurMin) * 60000);

    // --- Server-side availability check to prevent conflicting assignments ---
    // Buffer in minutes to add safety margin (default 45 minutes)
    const buffer_min = req.body.buffer_min !== undefined ? Number(req.body.buffer_min) : 45;
    const bufferMs = buffer_min * 60 * 1000;
    const conflicts = [];
    if (truck_ids && truck_ids.length > 0) {
      // Build date range for same-day deliveries (use local date of scheduled_at)
      const dayStart = new Date(sched);
      dayStart.setHours(0,0,0,0);
      const dayEnd = new Date(dayStart);
      dayEnd.setDate(dayEnd.getDate() + 1);

      // For each requested truck, fetch same-day deliveries assigned to it and check time window overlap
      for (const tId of truck_ids) {
        const existingDeliveries = await prisma.delivery.findMany({
          where: {
            trucks: { some: { truck_id: tId } },
            scheduled_at: { gte: dayStart, lt: dayEnd }
          },
          include: { trucks: true }
        });

        for (const ex of existingDeliveries) {
          // If the existing delivery is the one we're creating/updating, skip
          // (not relevant here since this is create)

          // Determine existing delivery time window
          if (!ex.departure_time || !ex.estimated_return_time) {
            // If existing delivery missing timing info, conservatively treat as conflict
            conflicts.push({ truck_id: tId, blocking_delivery: ex, reason: 'missing timing info' });
            continue;
          }

          const exDep = new Date(ex.departure_time).getTime();
          const exRet = new Date(ex.estimated_return_time).getTime();
          const exStart = exDep - bufferMs;
          const exEnd = exRet + bufferMs;

          const newStart = departure_time.getTime();
          const newEnd = estimated_return_time.getTime();

          // overlap if intervals intersect
          const overlap = !(newEnd <= exStart || newStart >= exEnd);
          if (overlap) {
            conflicts.push({ truck_id: tId, blocking_delivery: ex, reason: 'time window overlap' });
          }
        }
      }
    }

    if (conflicts.length > 0) {
      console.log('POST /api/deliveries conflict detected:', conflicts.map(c => ({ truck_id: c.truck_id, blocking_delivery_id: c.blocking_delivery.delivery_id })));
      return res.status(409).json({ error: 'One or more trucks unavailable for the requested slot', conflicts: conflicts.map(c => ({ truck_id: c.truck_id, blocking_delivery_id: c.blocking_delivery.delivery_id, blocking_scheduled_at: c.blocking_delivery.scheduled_at, blocking_estimated_return_time: c.blocking_delivery.estimated_return_time, reason: c.reason })) });
    }

    // Create delivery with trucks relation and save pricing info (snapshot customer info)
    // final_price = deliveryPrice * volume_m3
  const final_price = Number((deliveryPrice * (Number(volume_m3) || 0)).toFixed(2));
    const deliveryData = {
      customer_id: customerIdToUse || undefined,
      customer_name: customer_name || undefined,
      customer_phone: customer_phone || undefined,
      volume_m3,
      scheduled_at: sched,
      assigned_driver_id,
  cost: deliveryPrice !== undefined ? String(deliveryPrice) : undefined, // Decimal as string
  final_price: final_price !== undefined ? String(final_price) : undefined,
  status: status || 'pending',
  departure_time,
  estimated_delivery_time,
  estimated_return_time,
  minutes_per_m3: minutes_per_m3 || undefined,
  load_minutes: load_minutes || undefined,
      batching_time_min,
      filling_time_min,
      trucks: truck_ids && truck_ids.length > 0 ? {
        connect: truck_ids.map(id => ({ truck_id: id }))
      } : undefined,
      // Save pricing breakdown as JSON (optional, for audit/future use)
      pricing_details: {
        concretePricePerM3,
        concreteTotal,
        deliveryPrice,
        totalCost,
        usedParameters: paramMap
      },
      // keep chosen_route_id as optional reference
      chosen_route_id: chosen_route_id || undefined,
      // store route trajectory snapshot on delivery if provided
      route_trajectory: route_trajectory || undefined,
      // store the direct Google Maps link if provided
      route_link: route_link || undefined,
    };

    console.log('Creating delivery with data:', JSON.stringify(deliveryData));
    const delivery = await prisma.delivery.create({
      data: deliveryData,
      include: {
        customer: true,
        driver: true,
        routes: true,
        trucks: true,
      },
    });
    console.log('Delivery created:', JSON.stringify(delivery));

    // Create Route record with trajectory if provided (even if chosen_route_id is not set)
    if (route_trajectory || route_distance_km || route_duration_min || road_quality || route_description) {
      await prisma.route.create({
        data: {
          delivery_id: delivery.delivery_id,
          distance_km: route_distance_km || 0,
          duration_min: route_duration_min || 0,
          road_quality: road_quality || '',
          description: route_description || '',
          trajectory: route_trajectory || null,
          // optional link stored on the route as well
          // if route_link present in request body, it was saved on delivery and can be copied here if needed
          // Note: the current schema for Route does not include a `link` field; we store link on Delivery only.
        }
      });
    }
    // NOTE: Do NOT change truck status when scheduling a delivery. Availability is time-based.
    // Assign driver (set assigned_delivery_id if needed)
    if (assigned_driver_id) {
      await prisma.driver.update({
        where: { driver_id: assigned_driver_id },
        data: { assigned_delivery_id: delivery.delivery_id },
      });
    }
    res.status(201).json(delivery);
  } catch (err) {
    console.error('POST /api/deliveries error:', err);
    res.status(500).json({ error: 'Failed to create delivery.' });
  }
});

// GET /api/deliveries/:id
// Get a single delivery by ID (with customer, driver, routes, trucks)
router.get('/:id', async (req, res) => {
  try {
    const delivery = await prisma.delivery.findUnique({
      where: { delivery_id: parseInt(req.params.id) },
      include: {
        customer: true,
        driver: true,
        routes: true,
        trucks: true,
      },
    });
    if (!delivery) return res.status(404).json({ error: 'Delivery not found' });

    // Fetch latest cost parameters for recalculation if needed
    const params = await prisma.$queryRaw`
      SELECT DISTINCT ON (type) * FROM "CostParameter" ORDER BY type, effective_at DESC, id DESC
    `;
    const paramMap = {};
    params.forEach(p => { paramMap[p.type] = p; });
    const concretePricePerM3 = paramMap['concrete'] ? paramMap['concrete'].value : 0;

    let deliveryWithPricing = delivery;
    if (!delivery.pricing_details || delivery.pricing_details.totalCost === undefined) {
      const volume = delivery.volume_m3 || 0;
      const deliveryPrice = delivery.cost !== undefined ? Number(delivery.cost) : 0;
      const concreteTotal = concretePricePerM3 * volume;
      const totalCost = deliveryPrice + concreteTotal;
      const final_price = Number((deliveryPrice * volume).toFixed(2));
      deliveryWithPricing = {
        ...delivery,
        pricing_details: {
          concretePricePerM3,
          concreteTotal,
          deliveryPrice,
          totalCost,
          usedParameters: paramMap
        }
        , final_price
      };
    }
    res.json(deliveryWithPricing);
  } catch (error) {
    console.error('GET /api/deliveries/:id error:', error);
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/deliveries/:id
// Update a delivery (allow updating scheduled_at, trucks, and include relations)
router.put('/:id', async (req, res) => {
  try {
    const { customer_id, volume_m3, chosen_route_id, cost, status, assigned_driver_id, scheduled_at, truck_ids } = req.body;
    // Fetch existing delivery to compute final_price if needed
    const existing = await prisma.delivery.findUnique({ where: { delivery_id: parseInt(req.params.id) } });
    if (!existing) return res.status(404).json({ error: 'Delivery not found' });

    let updateData = {};
    if (customer_id !== undefined) updateData.customer_id = customer_id;
    if (volume_m3 !== undefined) updateData.volume_m3 = volume_m3;
    if (chosen_route_id !== undefined) updateData.chosen_route_id = chosen_route_id;
  if (cost !== undefined) updateData.cost = String(cost);
    if (status !== undefined) updateData.status = status;
    if (assigned_driver_id !== undefined) updateData.assigned_driver_id = assigned_driver_id;

    // Recompute final_price if cost or volume changed (or set from existing values)
    const newCost = (cost !== undefined) ? Number(cost) : Number(existing.cost || 0);
    const newVolume = (volume_m3 !== undefined) ? Number(volume_m3) : Number(existing.volume_m3 || 0);
  updateData.final_price = String(Number((newCost * newVolume).toFixed(2)));

    if (scheduled_at) {
      updateData.scheduled_at = new Date(scheduled_at);
    }
    // Server-side validation: if truck_ids or scheduled_at change, ensure no conflicts
    if (truck_ids || scheduled_at) {
      const newScheduled = updateData.scheduled_at ? new Date(updateData.scheduled_at) : new Date(existing.scheduled_at);
      const minutesPerM3 = req.body.minutes_per_m3 !== undefined ? Number(req.body.minutes_per_m3) : (existing.minutes_per_m3 !== undefined ? Number(existing.minutes_per_m3) : 5);
      const loadMin = Math.ceil((minutesPerM3 * (Number(volume_m3 !== undefined ? volume_m3 : existing.volume_m3) || 0)) || 0);
      const routeMin = (req.body.route_duration_min !== undefined) ? Number(req.body.route_duration_min) : (existing.route_duration_min !== undefined ? Number(existing.route_duration_min) : 0);
      const newDeparture = new Date(newScheduled.getTime() - loadMin * 60000);
      const newEstimatedReturn = new Date(newScheduled.getTime() + (loadMin + routeMin) * 60000);
      const bufferMin = req.body.buffer_min !== undefined ? Number(req.body.buffer_min) : 45;
      const bufferMs = bufferMin * 60 * 1000;

      const idsToCheck = truck_ids && truck_ids.length > 0 ? truck_ids : (existing.trucks ? existing.trucks.map(t => t.truck_id) : []);
      const conflicts = [];
      for (const tId of idsToCheck) {
        const existingDeliveries = await prisma.delivery.findMany({
          where: {
            delivery_id: { not: Number(req.params.id) },
            trucks: { some: { truck_id: tId } },
            scheduled_at: { gte: new Date(newScheduled).setHours(0,0,0,0), lt: new Date(newScheduled).setDate(new Date(newScheduled).getDate()+1) }
          }
        });
        for (const ex of existingDeliveries) {
          if (!ex.departure_time || !ex.estimated_return_time) {
            conflicts.push({ truck_id: tId, blocking_delivery: ex, reason: 'missing timing info' });
            continue;
          }
          const exDep = new Date(ex.departure_time).getTime();
          const exRet = new Date(ex.estimated_return_time).getTime();
          const exStart = exDep - bufferMs;
          const exEnd = exRet + bufferMs;
          const newStart = newDeparture.getTime();
          const newEnd = newEstimatedReturn.getTime();
          const overlap = !(newEnd <= exStart || newStart >= exEnd);
          if (overlap) {
            conflicts.push({ truck_id: tId, blocking_delivery: ex, reason: 'time window overlap' });
          }
        }
      }
      if (conflicts.length > 0) {
        return res.status(409).json({ error: 'Conflicting truck assignments', conflicts: conflicts.map(c => ({ truck_id: c.truck_id, blocking_delivery_id: c.blocking_delivery.delivery_id, reason: c.reason })) });
      }

      if (truck_ids) {
        updateData.trucks = { set: truck_ids.map(id => ({ truck_id: id })) };
      }
      // Persist minutes_per_m3 and load_minutes if provided
      if (req.body.minutes_per_m3 !== undefined) updateData.minutes_per_m3 = Number(req.body.minutes_per_m3);
      if (req.body.load_minutes !== undefined) updateData.load_minutes = Number(req.body.load_minutes);
    }

    const delivery = await prisma.delivery.update({
      where: { delivery_id: parseInt(req.params.id) },
      data: updateData,
      include: {
        customer: true,
        driver: true,
        routes: true,
        trucks: true,
      },
    });
    // If delivery was marked completed, reliably release trucks and driver
    let releasedIds = [];
    if (req.body.status === 'completed') {
      try {
        const deliveryId = delivery.delivery_id;
        console.log(`Delivery ${deliveryId} marked completed — attempting to release trucks and driver.`);
        // Find all trucks linked to this delivery via the many-to-many relation
        let linkedTrucks = await prisma.truck.findMany({ where: { deliveries: { some: { delivery_id: deliveryId } } } });
        // If findMany returned nothing, fall back to the delivery.trucks relation returned by the update
        if ((!linkedTrucks || linkedTrucks.length === 0) && delivery.trucks && delivery.trucks.length > 0) {
          console.log(`findMany returned no trucks for delivery ${deliveryId}; falling back to delivery.trucks relation.`);
          // build minimal truck objects from relation
          linkedTrucks = delivery.trucks.map(t => ({ truck_id: t.truck_id }));
        }

        if (linkedTrucks && linkedTrucks.length > 0) {
          const ids = linkedTrucks.map(t => t.truck_id);
          const updateRes = await prisma.truck.updateMany({ where: { truck_id: { in: ids } }, data: { status: 'available' } });
          console.log(`Released ${updateRes.count} truck(s) for delivery ${deliveryId}`);
          releasedIds = ids;
        } else {
          console.log(`No linked trucks found for delivery ${deliveryId}`);
          releasedIds = [];
        }

        if (delivery.assigned_driver_id) {
          await prisma.driver.update({ where: { driver_id: delivery.assigned_driver_id }, data: { assigned_delivery_id: null } });
          console.log(`Cleared assigned_delivery_id for driver ${delivery.assigned_driver_id}`);
        }
      } catch (releaseErr) {
        console.error('Failed to release trucks/drivers after marking completed:', releaseErr);
      }
    }
  // Return delivery plus explicit released_truck_ids for client visibility
  res.json({ delivery, released_truck_ids: releasedIds });
  } catch (error) {
    console.error('PUT /api/deliveries/:id error:', error);
    res.status(400).json({ error: error.message });
  }
});

// DELETE /api/deliveries/:id
// Delete a delivery
router.delete('/:id', async (req, res) => {
  try {
    // fetch delivery to know assigned trucks/drivers
    const id = parseInt(req.params.id);
    const existing = await prisma.delivery.findUnique({ where: { delivery_id: id }, include: { trucks: true } });
    if (existing) {
      // release trucks
      if (existing.trucks && existing.trucks.length > 0) {
        await Promise.all(existing.trucks.map(t => prisma.truck.update({ where: { truck_id: t.truck_id }, data: { status: 'available' } })));
      }
      // clear assigned driver if any
      if (existing.assigned_driver_id) {
        await prisma.driver.update({ where: { driver_id: existing.assigned_driver_id }, data: { assigned_delivery_id: null } });
      }
      // Delete related Route records first to avoid FK constraint (Route.delivery_id -> Delivery.delivery_id)
      try {
        const delRoutes = await prisma.route.deleteMany({ where: { delivery_id: id } });
        console.log(`Deleted ${delRoutes.count} route(s) related to delivery ${id}`);
      } catch (routeDelErr) {
        console.error('Failed to delete related routes for delivery', id, routeDelErr);
        // Continue - we'll still attempt to delete delivery; if it fails we'll return error below
      }
    }
    await prisma.delivery.delete({ where: { delivery_id: id } });
    res.status(204).end();
  } catch (error) {
    console.error('DELETE /api/deliveries/:id error:', error);
    res.status(400).json({ error: error.message });
  }
});

module.exports = router;
