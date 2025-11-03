/**
 * Routes API router
 * Handles route calculation (via OSRM), OSM metadata aggregation, cost estimation, and CRUD for Route entity.
 */
const express = require('express');
const axios = require('axios');
const { getSegmentMetadata } = require('../osmServices');
const router = express.Router();
const prisma = require('../prismaClient');

// POST /api/routes
// Calculate route(s) between factory and customer, aggregate OSM metadata, estimate cost, and batching
router.post('/', async (req, res) => {
  // Accept batching info (tripsPerTruck) if present, default to 1
  const { factory, customer, tripsPerTruck = 1 } = req.body;
  console.log('Received:', req.body);
  if (!factory || !customer) {
    return res.status(400).json({ error: 'Factory and customer coordinates are required.' });
  }

  try {
    // OSRM expects [lon,lat]
    const factoryCoord = `${factory[1]},${factory[0]}`;
    const customerCoord = `${customer[1]},${customer[0]}`;
    const url = `https://router.project-osrm.org/route/v1/driving/${factoryCoord};${customerCoord}?overview=full&alternatives=true&geometries=geojson`;
    console.log('OSRM URL:', url);
    const response = await axios.get(url);
    // For each route, sample segments and fetch OSM metadata
    const routes = await Promise.all(response.data.routes.map(async (route, idx) => {
      // Sample every Nth point to avoid too many DB queries (adjust as needed)
      const coords = route.geometry.coordinates;
      const N = Math.max(1, Math.floor(coords.length / 10)); // sample up to 10 segments
      let segmentMetas = [];
      for (let i = 0; i < coords.length - 1; i += N) {
        const [lon1, lat1] = coords[i];
        const [lon2, lat2] = coords[i + 1];
        console.log(`Querying segment ${i} of route ${idx + 1}`);
        try {
          const meta = await getSegmentMetadata(lon1, lat1, lon2, lat2);
          if (meta) segmentMetas.push(meta);
        } catch (e) {
          console.error('DB error for segment:', e);
        }
      }
      // Aggregate metadata (e.g., count by highway type)
      const highwayCounts = {};
      const surfaceCounts = {};
      let climbs = 0;
      segmentMetas.forEach(meta => {
        if (meta.highway) highwayCounts[meta.highway] = (highwayCounts[meta.highway] || 0) + 1;
        if (meta.surface) surfaceCounts[meta.surface] = (surfaceCounts[meta.surface] || 0) + 1;
        if (meta.incline && /up|\d+%|\d+deg|\d+\u00b0/.test(meta.incline)) climbs++;
      });

      // --- Calculate percentage breakdowns ---
      const totalSegments = segmentMetas.length || 1;
      const highwayPercent = {};
      const surfacePercent = {};
      Object.entries(highwayCounts).forEach(([k, v]) => {
        highwayPercent[k] = ((v / totalSegments) * 100).toFixed(1) + '%';
      });
      Object.entries(surfaceCounts).forEach(([k, v]) => {
        surfacePercent[k] = ((v / totalSegments) * 100).toFixed(1) + '%';
      });

      // --- Improved Scoring system ---
      let roadQualityPenalty = 1.0;
      // Highway type scoring (more granular)
      if (highwayCounts['motorway']) roadQualityPenalty *= 0.85; // best
      if (highwayCounts['trunk']) roadQualityPenalty *= 0.9;
      if (highwayCounts['primary']) roadQualityPenalty *= 0.95;
      if (highwayCounts['secondary']) roadQualityPenalty *= 1.05;
      if (highwayCounts['tertiary']) roadQualityPenalty *= 1.10;
      if (highwayCounts['residential']) roadQualityPenalty *= 1.15;
      if (highwayCounts['track']) roadQualityPenalty *= 1.25;
      if (highwayCounts['unclassified']) roadQualityPenalty *= 1.20;
      // Surface scoring (more granular)
      if (surfaceCounts['asphalt']) roadQualityPenalty *= 0.95;
      if (surfaceCounts['paved']) roadQualityPenalty *= 1.0;
      if (surfaceCounts['gravel']) roadQualityPenalty *= 1.15;
      if (surfaceCounts['dirt']) roadQualityPenalty *= 1.25;
      if (surfaceCounts['unpaved']) roadQualityPenalty *= 1.20;
      // Climb penalty (stronger)
      if (climbs > 0) roadQualityPenalty *= (1 + 0.10 * climbs);

      // --- Realistic Cost calculation with batching adjustment ---
      // Base fee (DA), per km, per minute, and road/traffic penalty
      const BASE_FEE = 2500; // DA, covers loading, admin, etc.
      const PER_KM = 120;    // DA per km (fuel, wear, etc.)
      const PER_MIN = 35;    // DA per minute (driver labor, time)
      const km = route.distance / 1000;
      const min = route.duration / 60;
      // Penalty for poor roads, climbs, etc. (already calculated above)
      // If batching, multiply cost and duration by tripsPerTruck (business logic: each truck does multiple trips, so cost/time scale accordingly)
      const batchingMultiplier = Math.max(1, Number(tripsPerTruck));
      const cost = Math.round(
        (BASE_FEE + (km * PER_KM * roadQualityPenalty) + (min * PER_MIN)) * batchingMultiplier
      );
      const adjustedDuration = route.duration * batchingMultiplier;

      return {
        id: idx + 1,
        distance: route.distance,
        duration: route.duration,
        adjustedDuration, // duration after batching adjustment
        geometry: route.geometry,
        cost,
        batching: {
          tripsPerTruck: batchingMultiplier,
          batchingApplied: batchingMultiplier > 1
        },
        osm_summary: {
          highway: highwayCounts,
          highway_percent: highwayPercent,
          surface: surfaceCounts,
          surface_percent: surfacePercent,
          climbs,
          segments_sampled: segmentMetas.length,
          roadQualityPenalty: roadQualityPenalty.toFixed(2),
        },
      };
    }));

    res.json({ routes });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch routes from OSRM.' });
  }
});

// --- Prisma CRUD for Route entity ---

// POST /api/routes
// Create a new route record
router.post('/', async (req, res) => {
  try {
    const { delivery_id, distance_km, duration_min, road_quality, description } = req.body;
    const route = await prisma.route.create({
      data: { delivery_id, distance_km, duration_min, road_quality, description },
    });
    res.status(201).json(route);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// GET /api/routes
// Get all routes
router.get('/', async (req, res) => {
  try {
    const routes = await prisma.route.findMany();
    res.json(routes);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/routes/:id
// Get a single route by ID (with validation)
router.get('/:id', async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) {
    return res.status(400).json({ error: 'Invalid route ID' });
  }
  try {
    const route = await prisma.route.findUnique({
      where: { route_id: id },
    });
    if (!route) return res.status(404).json({ error: 'Route not found' });
    res.json(route);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/routes/:id
// Update a route
router.put('/:id', async (req, res) => {
  try {
    const { delivery_id, distance_km, duration_min, road_quality, description } = req.body;
    const route = await prisma.route.update({
      where: { route_id: parseInt(req.params.id) },
      data: { delivery_id, distance_km, duration_min, road_quality, description },
    });
    res.json(route);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// DELETE /api/routes/:id
// Delete a route
router.delete('/:id', async (req, res) => {
  try {
    await prisma.route.delete({
      where: { route_id: parseInt(req.params.id) },
    });
    res.status(204).end();
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

module.exports = router;