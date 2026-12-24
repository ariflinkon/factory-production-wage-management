-- কারিগরের নামে মাল, সাব-কন্ট্রাক্টের বিল, অপচয়ের হার ১/১০০ শতাংশে
ALTER TABLE "StockMove" ADD COLUMN "workerId" UUID;
ALTER TABLE "StockMove" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "SubJob" ADD COLUMN "billed" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "BomVersion" RENAME COLUMN "wastePct" TO "wasteBp";
