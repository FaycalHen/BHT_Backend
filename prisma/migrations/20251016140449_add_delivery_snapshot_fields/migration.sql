/*
  Warnings:

  - You are about to alter the column `cost` on the `Delivery` table. The data in that column could be lost. The data in that column will be cast from `DoublePrecision` to `Decimal(65,30)`.
  - The `trajectory` column on the `Route` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- AlterTable
ALTER TABLE "Delivery" ADD COLUMN     "customer_name" TEXT,
ADD COLUMN     "customer_phone" TEXT,
ADD COLUMN     "delivered_at" TIMESTAMP(3),
ADD COLUMN     "final_price" DECIMAL(65,30),
ADD COLUMN     "pricing_details" JSONB,
ADD COLUMN     "route_trajectory" JSONB,
ALTER COLUMN "chosen_route_id" DROP NOT NULL,
ALTER COLUMN "cost" SET DATA TYPE DECIMAL(65,30);

-- AlterTable
ALTER TABLE "Route" DROP COLUMN "trajectory",
ADD COLUMN     "trajectory" JSONB;

-- CreateIndex
CREATE INDEX "Customer_phone_idx" ON "Customer"("phone");

-- CreateIndex
CREATE INDEX "Delivery_scheduled_at_idx" ON "Delivery"("scheduled_at");

-- CreateIndex
CREATE INDEX "Delivery_status_idx" ON "Delivery"("status");
