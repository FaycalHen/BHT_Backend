// Script to assign the minimum set of trucks to each delivery so their combined capacity meets or exceeds the delivery volume
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const trucks = await prisma.truck.findMany({ orderBy: { capacity_m3: 'desc' } });
  if (trucks.length === 0) {
    console.log('No trucks found.');
    return;
  }
  const deliveries = await prisma.delivery.findMany();
  let updated = 0;
  for (const delivery of deliveries) {
    let needed = delivery.volume_m3;
    let assigned = [];
    for (const truck of trucks) {
      if (needed <= 0) break;
      assigned.push(truck.truck_id);
      needed -= truck.capacity_m3;
    }
    if (assigned.length > 0) {
      await prisma.delivery.update({
        where: { delivery_id: delivery.delivery_id },
        data: {
          trucks: {
            set: assigned.map(id => ({ truck_id: id }))
          }
        }
      });
      updated++;
      console.log(`Assigned trucks [${assigned.join(', ')}] to delivery ${delivery.delivery_id} (volume: ${delivery.volume_m3})`);
    } else {
      console.log(`No trucks assigned to delivery ${delivery.delivery_id} (volume: ${delivery.volume_m3})`);
    }
  }
  console.log(`Done. Updated ${updated} deliveries.`);
}

main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());