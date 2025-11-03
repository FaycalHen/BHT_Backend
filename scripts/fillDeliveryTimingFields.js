// Script to fill missing timing fields for all deliveries
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const deliveries = await prisma.delivery.findMany();
  for (const delivery of deliveries) {
    // Always update to ensure logic is correct
    const batching_time_min = Math.ceil((delivery.volume_m3 / 5) * 10); // 10 min per 5m3
    const filling_time_min = 5; // Default 5 min (or update if you have truck count info)
    const travel_time_min = 30; // Replace with real route if available
    const sched = delivery.scheduled_at ? new Date(delivery.scheduled_at) : new Date();
    // Correct logic: scheduled_at is arrival time
    const departure_time = new Date(sched.getTime() - travel_time_min * 60000);
    const estimated_delivery_time = sched;
    const estimated_return_time = new Date(sched.getTime() + travel_time_min * 60000);

    await prisma.delivery.update({
      where: { delivery_id: delivery.delivery_id },
      data: {
        departure_time,
        estimated_delivery_time,
        estimated_return_time,
        batching_time_min,
        filling_time_min,
      },
    });
    console.log(`Updated delivery ${delivery.delivery_id}`);
  }
  console.log('All deliveries updated.');
}

main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
