-- CreateTable
CREATE TABLE "Truck" (
    "truck_id" SERIAL NOT NULL,
    "plateNumber" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "capacity_m3" DOUBLE PRECISION NOT NULL,
    "driver_id" INTEGER,

    CONSTRAINT "Truck_pkey" PRIMARY KEY ("truck_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Truck_plateNumber_key" ON "Truck"("plateNumber");

-- AddForeignKey
ALTER TABLE "Truck" ADD CONSTRAINT "Truck_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "Driver"("driver_id") ON DELETE SET NULL ON UPDATE CASCADE;
