// prismaClient.js
// Initializes and exports a Prisma client instance for use in the backend

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

module.exports = prisma;
