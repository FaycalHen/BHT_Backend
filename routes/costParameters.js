// routes/costParameters.js
// API for managing cost parameters (fuel, repair, concrete price, etc.) with versioning/history

const express = require('express');
const router = express.Router();
const prisma = require('../prismaClient');

/**
 * GET /api/cost-parameters
 * Returns the latest value for each cost parameter type.
 */
router.get('/', async (req, res) => {
  try {
    // Get the latest value for each type
    const latestParams = await prisma.$queryRaw`
      SELECT DISTINCT ON (type) * FROM "CostParameter" ORDER BY type, effective_at DESC, id DESC
    `;
    res.json(latestParams);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/cost-parameters/history/:type
 * Returns the full history for a given parameter type (e.g., 'fuel', 'concrete').
 */
router.get('/history/:type', async (req, res) => {
  try {
    const { type } = req.params;
    const history = await prisma.costParameter.findMany({
      where: { type },
      orderBy: { effective_at: 'desc' },
    });
    res.json(history);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/cost-parameters
 * Add a new cost parameter value (creates a new version). Only for authorized users.
 * Body: { type, value, currency, note, modified_by }
 */
router.post('/', async (req, res) => {
  // TODO: Add authentication/authorization check here
  try {
    const { type, value, currency, note, modified_by } = req.body;
    if (!type || value === undefined) {
      return res.status(400).json({ error: 'type and value are required' });
    }
    const param = await prisma.costParameter.create({
      data: {
        type,
        value: Number(value),
        currency,
        note,
        modified_by,
      },
    });
    res.status(201).json(param);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

module.exports = router;
