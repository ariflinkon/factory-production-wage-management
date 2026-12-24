-- এক ইউনিট থেকে আরেক ইউনিটে শ্রমিক বদলি (তারিখসহ, যাতে পুরোনো মাসের হিসাব না বদলায়) এবং ফ্লোরের TV লিংকের নাম
CREATE TABLE "Transfer" (
  "id" UUID NOT NULL, "factoryId" UUID NOT NULL, "workerId" UUID NOT NULL, "fromUnitId" UUID, "toUnitId" UUID,
  "date" TEXT NOT NULL, "note" TEXT, "by" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Transfer_pkey" PRIMARY KEY ("id"));
CREATE INDEX "Transfer_factoryId_workerId_date_idx" ON "Transfer"("factoryId", "workerId", "date");
ALTER TABLE "Transfer" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Transfer" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Transfer" TO karkhana_app;
ALTER TABLE "Transfer" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Transfer" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Transfer" ADD FOREIGN KEY ("factoryId", "fromUnitId") REFERENCES "Unit"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Transfer" ADD FOREIGN KEY ("factoryId", "toUnitId") REFERENCES "Unit"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "PublicLink" ADD COLUMN "label" TEXT;
