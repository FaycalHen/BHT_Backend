/**
 * Trucks API router
 * Handles CRUD operations for trucks, including assignment and retirement.
 */
const express = require('express');
const router = express.Router();
const prisma = require('../prismaClient');

// GET /api/trucks
// List all trucks (not retired) with driver info
router.get('/', async (req, res) => {
  try {
    const trucks = await prisma.truck.findMany({
      where: { retired: false },
      include: { driver: true }
    });
    res.json(trucks);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/trucks
// Add a new truck (optionally assign driver)
router.post('/', async (req, res) => {
  try {
    const { plateNumber, status, capacity_m3, driver_id } = req.body;
    if (!plateNumber || !status || !capacity_m3) {
      return res.status(400).json({ error: 'Missing required fields.' });
    }
    const newTruck = await prisma.truck.create({
      data: {
        plateNumber,
        status,
        capacity_m3: Number(capacity_m3),
        driver_id: driver_id || null
      }
    });
    res.status(201).json(newTruck);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// PUT /api/trucks/:id
// Edit a truck (status, driver, etc)
router.put('/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { plateNumber, status, capacity_m3, driver_id } = req.body;
    const updateData = {};
    if (plateNumber !== undefined) updateData.plateNumber = plateNumber;
    if (status !== undefined) updateData.status = status;
    if (capacity_m3 !== undefined) updateData.capacity_m3 = Number(capacity_m3);
    if (driver_id !== undefined) updateData.driver_id = driver_id;
    const truck = await prisma.truck.update({
      where: { truck_id: id },
      data: updateData
    });
    res.json(truck);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// DELETE /api/trucks/:id
// Retire (soft-delete) a truck
router.delete('/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    await prisma.truck.update({
      where: { truck_id: id },
      data: { retired: true }
    });
    res.status(204).end();
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

module.exports = router;
