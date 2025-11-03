// Script to assign all trucks to all deliveries (for demo/testing)
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const trucks = await prisma.truck.findMany();
  if (trucks.length === 0) {
    console.log('No trucks found.');
    return;
  }
  const truckIds = trucks.map(t => t.truck_id);
  const deliveries = await prisma.delivery.findMany();
  let updated = 0;
  for (const delivery of deliveries) {
    await prisma.delivery.update({
      where: { delivery_id: delivery.delivery_id },
      data: {
        trucks: {
          set: truckIds.map(id => ({ truck_id: id }))
        }
      }
    });
    updated++;
    console.log(`Assigned all trucks to delivery ${delivery.delivery_id}`);
  }
  console.log(`Done. Updated ${updated} deliveries.`);
}

main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());