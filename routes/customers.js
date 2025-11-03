// routes/customers.js
/**
 * Customers API router
 * Handles CRUD operations for customers, including address and geolocation info.
 */
const express = require('express');
const router = express.Router();
const prisma = require('../prismaClient');

// POST /api/customers
// Create a new customer
router.post('/', async (req, res) => {
  try {
    const { name, phone, address, latitude, longitude } = req.body;
    const customer = await prisma.customer.create({
      data: { name, phone, address, latitude, longitude },
    });
    res.status(201).json(customer);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// GET /api/customers
// Get all customers
router.get('/', async (req, res) => {
  try {
    const customers = await prisma.customer.findMany();
    res.json(customers);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/customers/:id
// Get a single customer by ID
router.get('/:id', async (req, res) => {
  try {
    const customer = await prisma.customer.findUnique({
      where: { customer_id: parseInt(req.params.id) },
    });
    if (!customer) return res.status(404).json({ error: 'Customer not found' });
    res.json(customer);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/customers/:id
// Update a customer (name, phone, address, geolocation)
router.put('/:id', async (req, res) => {
  try {
    const { name, phone, address, latitude, longitude } = req.body;
    const customer = await prisma.customer.update({
      where: { customer_id: parseInt(req.params.id) },
      data: { name, phone, address, latitude, longitude },
    });
    res.json(customer);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// DELETE /api/customers/:id
// Delete a customer
router.delete('/:id', async (req, res) => {
  try {
    await prisma.customer.delete({
      where: { customer_id: parseInt(req.params.id) },
    });
    res.status(204).end();
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

module.exports = router;
