// Script to assign a default customer to deliveries with missing or invalid customer_id
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  // 1. Ensure a default customer exists
  let defaultCustomer = await prisma.customer.findFirst({
    where: { name: 'Default Customer' },
  });
  if (!defaultCustomer) {
    defaultCustomer = await prisma.customer.create({
      data: {
        name: 'Default Customer',
        phone: '0000000000',
        address: 'Default Address',
        latitude: 0,
        longitude: 0,
      },
    });
    console.log('Created default customer:', defaultCustomer.customer_id);
  }

  // 2. Find deliveries with missing or invalid customer_id
  const deliveries = await prisma.delivery.findMany();
  let fixed = 0;
  for (const delivery of deliveries) {
    let needsFix = false;
    if (!delivery.customer_id) {
      needsFix = true;
    } else {
      // Check if customer exists
      const customer = await prisma.customer.findUnique({ where: { customer_id: delivery.customer_id } });
      if (!customer) needsFix = true;
    }
    if (needsFix) {
      await prisma.delivery.update({
        where: { delivery_id: delivery.delivery_id },
        data: { customer_id: defaultCustomer.customer_id },
      });
      fixed++;
      console.log(`Fixed delivery ${delivery.delivery_id}`);
    }
  }
  console.log(`Done. Fixed ${fixed} deliveries.`);
}

main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());