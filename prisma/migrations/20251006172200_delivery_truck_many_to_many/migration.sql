-- CreateTable
CREATE TABLE "_DeliveryToTruck" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL,

    CONSTRAINT "_DeliveryToTruck_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_DeliveryToTruck_B_index" ON "_DeliveryToTruck"("B");

-- AddForeignKey
ALTER TABLE "_DeliveryToTruck" ADD CONSTRAINT "_DeliveryToTruck_A_fkey" FOREIGN KEY ("A") REFERENCES "Delivery"("delivery_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DeliveryToTruck" ADD CONSTRAINT "_DeliveryToTruck_B_fkey" FOREIGN KEY ("B") REFERENCES "Truck"("truck_id") ON DELETE CASCADE ON UPDATE CASCADE;
