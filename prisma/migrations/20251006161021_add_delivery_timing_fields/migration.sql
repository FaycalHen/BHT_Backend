-- AlterTable
ALTER TABLE "Delivery" ADD COLUMN     "batching_time_min" INTEGER,
ADD COLUMN     "departure_time" TIMESTAMP(3),
ADD COLUMN     "estimated_delivery_time" TIMESTAMP(3),
ADD COLUMN     "estimated_return_time" TIMESTAMP(3),
ADD COLUMN     "filling_time_min" INTEGER;
