// Script to print all deliveries with their customer_id and the corresponding customer (if any)
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const deliveries = await prisma.delivery.findMany();
  for (const delivery of deliveries) {
    let customer = null;
    if (delivery.customer_id) {
      customer = await prisma.customer.findUnique({ where: { customer_id: delivery.customer_id } });
    }
    console.log({
      delivery_id: delivery.delivery_id,
      customer_id: delivery.customer_id,
      customer: customer ? { name: customer.name, phone: customer.phone, address: customer.address } : null,
    });
  }
  await prisma.$disconnect();
}

main().catch(e => { console.error(e); process.exit(1); });
