// routes/drivers.js
/**
 * Drivers API router
 * Handles CRUD operations for drivers, including assignment to deliveries.
 */
const express = require('express');
const router = express.Router();
const prisma = require('../prismaClient');

// POST /api/drivers
// Create a new driver
router.post('/', async (req, res) => {
  try {
    const { name, phone, assigned_delivery_id } = req.body;
    const driver = await prisma.driver.create({
      data: { name, phone, assigned_delivery_id },
    });
    res.status(201).json(driver);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// GET /api/drivers
// Get all drivers
router.get('/', async (req, res) => {
  try {
    const drivers = await prisma.driver.findMany();
    res.json(drivers);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/drivers/:id
// Get a single driver by ID
router.get('/:id', async (req, res) => {
  try {
    const driver = await prisma.driver.findUnique({
      where: { driver_id: parseInt(req.params.id) },
    });
    if (!driver) return res.status(404).json({ error: 'Driver not found' });
    res.json(driver);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/drivers/:id
// Update a driver (name, phone, assigned delivery)
router.put('/:id', async (req, res) => {
  try {
    const { name, phone, assigned_delivery_id } = req.body;
    const driver = await prisma.driver.update({
      where: { driver_id: parseInt(req.params.id) },
      data: { name, phone, assigned_delivery_id },
    });
    res.json(driver);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// DELETE /api/drivers/:id
// Delete a driver
router.delete('/:id', async (req, res) => {
  try {
    await prisma.driver.delete({
      where: { driver_id: parseInt(req.params.id) },
    });
    res.status(204).end();
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

module.exports = router;
