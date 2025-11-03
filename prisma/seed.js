// Seed script for concrete delivery system
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Starting seed...');
  // Clear relevant tables (safe for development)
  await prisma.route.deleteMany();
  await prisma.delivery.deleteMany();
  await prisma.truck.deleteMany();
  await prisma.driver.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.costParameter.deleteMany();

  // Create 5 drivers
  const driversData = [
    { name: 'Ahmed Benali', phone: '+213661234567' },
    { name: 'Samir Bouzid', phone: '+213662345678' },
    { name: 'Nadia Khelifi', phone: '+213663456789' },
    { name: 'Yacine Amrani', phone: '+213664567890' },
    { name: 'Leila Haddad', phone: '+213665678901' },
  ];
  const drivers = [];
  for (const d of driversData) {
    drivers.push(await prisma.driver.create({ data: d }));
  }

  // Create 5 trucks and link each to a driver (one-to-one)
  const trucksData = [
    { plateNumber: 'DZ-01-ABC', capacity_m3: 9.0, status: 'available' },
    { plateNumber: 'DZ-02-DEF', capacity_m3: 10.5, status: 'available' },
    { plateNumber: 'DZ-03-GHI', capacity_m3: 8.0, status: 'available' },
    { plateNumber: 'DZ-04-JKL', capacity_m3: 12.0, status: 'available' },
    { plateNumber: 'DZ-05-MNO', capacity_m3: 11.0, status: 'available' },
  ];
  const trucks = [];
  for (let i = 0; i < trucksData.length; i++) {
    // attach driver i to truck i
    const t = await prisma.truck.create({ data: { ...trucksData[i], driver_id: drivers[i].driver_id } });
    trucks.push(t);
    // also add truck relation on driver
    await prisma.driver.update({ where: { driver_id: drivers[i].driver_id }, data: { trucks: { connect: { truck_id: t.truck_id } } } });
  }

  // Create 5 customers
  const customersData = [
    { name: 'Entreprise Batna', phone: '+213555111222', address: 'Batna, Algeria', latitude: 35.5559, longitude: 6.1741 },
    { name: 'Sarl Oran Sud', phone: '+213555333444', address: 'Oran, Algeria', latitude: 35.6971, longitude: -0.6308 },
    { name: 'Eurl Tlemcen', phone: '+213555555666', address: 'Tlemcen, Algeria', latitude: 34.8828, longitude: -1.3160 },
    { name: 'SPA Alger Centre', phone: '+213555777888', address: 'Algiers, Algeria', latitude: 36.7538, longitude: 3.0588 },
    { name: 'Société Constantine', phone: '+213555999000', address: 'Constantine, Algeria', latitude: 36.365, longitude: 6.6147 },
  ];
  const customers = [];
  for (const c of customersData) {
    customers.push(await prisma.customer.create({ data: c }));
  }

  // Create cost parameters (realistic examples)
  const now = new Date();
  const costParams = [
    { type: 'fuel', value: 200, currency: 'DA', effective_at: now, modified_by: 'seed' , note: 'Estimated fuel cost per trip' },
    { type: 'repair', value: 500, currency: 'DA', effective_at: now, modified_by: 'seed', note: 'Allocation per trip for maintenance' },
    { type: 'labor', value: 1500, currency: 'DA', effective_at: now, modified_by: 'seed', note: 'Driver labor per trip' },
    { type: 'concrete', value: 12000, currency: 'DA', effective_at: now, modified_by: 'seed', note: 'Concrete price per m3' },
    { type: 'overhead', value: 800, currency: 'DA', effective_at: now, modified_by: 'seed', note: 'General overhead per delivery' },
  ];
  for (const p of costParams) await prisma.costParameter.create({ data: p });

  // Create 10 deliveries: 5 in October 2025 and 5 in November 2025
  const deliveries = [];
  const octDates = ['2025-10-04T08:00:00+01:00','2025-10-08T09:00:00+01:00','2025-10-12T10:30:00+01:00','2025-10-18T07:45:00+01:00','2025-10-25T11:00:00+01:00'];
  const novDates = ['2025-11-03T08:30:00+01:00','2025-11-07T09:15:00+01:00','2025-11-12T10:00:00+01:00','2025-11-18T13:30:00+01:00','2025-11-24T07:00:00+01:00'];

  // helper to pick round-robin
  function pick(arr, i) { return arr[i % arr.length]; }

  for (let i = 0; i < 5; i++) {
    const data = {
      customer_id: customers[i % customers.length].customer_id,
      customer_name: customers[i % customers.length].name,
      customer_phone: customers[i % customers.length].phone,
      volume_m3: (8 + i * 2),
      cost: String(10000 + i * 2000),
      final_price: String(((10000 + i * 2000) * (8 + i * 2)).toFixed(2)),
      status: 'completed',
      assigned_driver_id: drivers[i % drivers.length].driver_id,
      scheduled_at: new Date(octDates[i]),
      departure_time: new Date(new Date(octDates[i]).getTime() - 45 * 60000),
      estimated_delivery_time: new Date(octDates[i]),
      estimated_return_time: new Date(new Date(octDates[i]).getTime() + 60 * 60000),
      batching_time_min: 20,
      filling_time_min: 5,
      pricing_details: { note: 'seed oct', deliveryPrice: Number(10000 + i * 2000) },
      trucks: { connect: { truck_id: trucks[i % trucks.length].truck_id } },
    };
    deliveries.push(await prisma.delivery.create({ data }));
  }

  for (let i = 0; i < 5; i++) {
    const data = {
      customer_id: customers[(i+1) % customers.length].customer_id,
      customer_name: customers[(i+1) % customers.length].name,
      customer_phone: customers[(i+1) % customers.length].phone,
      volume_m3: (10 + i * 3),
      cost: String(12000 + i * 2500),
      final_price: String(((12000 + i * 2500) * (10 + i * 3)).toFixed(2)),
      status: 'scheduled',
      assigned_driver_id: drivers[(i+1) % drivers.length].driver_id,
      scheduled_at: new Date(novDates[i]),
      departure_time: new Date(new Date(novDates[i]).getTime() - 50 * 60000),
      estimated_delivery_time: new Date(novDates[i]),
      estimated_return_time: new Date(new Date(novDates[i]).getTime() + 70 * 60000),
      batching_time_min: 25,
      filling_time_min: 5,
      pricing_details: { note: 'seed nov', deliveryPrice: Number(12000 + i * 2500) },
      trucks: { connect: { truck_id: trucks[(i+1) % trucks.length].truck_id } },
    };
    deliveries.push(await prisma.delivery.create({ data }));
  }

  // Create route entries for deliveries with simple distances/durations
  for (let i = 0; i < deliveries.length; i++) {
    await prisma.route.create({ data: {
      delivery_id: deliveries[i].delivery_id,
      distance_km: 5 + i * 1.3,
      duration_min: 15 + i * 3,
      road_quality: i % 3 === 0 ? 'good' : (i % 3 === 1 ? 'average' : 'poor'),
      description: `Seed route ${i+1}`,
      trajectory: null,
    }});
  }

  console.log('Seed complete. Drivers:', drivers.length, 'Trucks:', trucks.length, 'Customers:', customers.length, 'Deliveries:', deliveries.length);
}

main()
  .catch(e => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
