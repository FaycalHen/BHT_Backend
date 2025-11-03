/**
 * Main Express server entrypoint for Concrete Delivery API
 * - Sets up middleware, mounts all API routers, and starts the server.
 * - Each route is handled in its own file under /routes for clarity and maintainability.
 */

const express = require('express');
const cors = require('cors');
const app = express();
const PORT = 5000;

// Global middleware
app.use(cors());
app.use(express.json());

// Mount API routers (each router handles a resource or feature area)
app.use('/api/routes', require('./routes/routes'));           // Route calculation and metadata
app.use('/api/customers', require('./routes/customers'));     // Customer management
app.use('/api/drivers', require('./routes/drivers'));         // Driver management
app.use('/api/deliveries', require('./routes/deliveries'));   // Delivery CRUD
app.use('/api/deliveries', require('./routes/deliveryCheck'));// Delivery feasibility check
app.use('/api/trucks', require('./routes/trucks'));           // Truck management

app.use('/api/analytics', require('./routes/analytics'));     // Analytics and dashboard stats
app.use('/api/cost-parameters', require('./routes/costParameters')); // Cost parameters management

// Health check endpoint
app.get('/', (req, res) => {
  res.send('Concrete Delivery API is running!');
});

// Start the server
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});