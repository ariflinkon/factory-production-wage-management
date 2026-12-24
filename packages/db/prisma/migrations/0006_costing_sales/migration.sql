-- মজুরি কোন লটে গেল (চূড়ান্ত হওয়ার সময় একবার লেখা, আর বদলায় না) এবং ক্রেতার ফেরত মাল
CREATE TABLE "LabourShare" (
  "id" UUID NOT NULL, "factoryId" UUID NOT NULL, "runId" UUID, "workerId" UUID NOT NULL, "lotId" UUID,
  "date" TEXT NOT NULL, "amount" BIGINT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LabourShare_pkey" PRIMARY KEY ("id"));
CREATE INDEX "LabourShare_factoryId_lotId_idx" ON "LabourShare"("factoryId", "lotId");
CREATE INDEX "LabourShare_factoryId_date_idx" ON "LabourShare"("factoryId", "date");
CREATE TABLE "SalesReturn" (
  "id" UUID NOT NULL, "factoryId" UUID NOT NULL, "no" INTEGER NOT NULL, "invoiceId" UUID NOT NULL, "partyId" UUID NOT NULL,
  "date" TEXT NOT NULL, "lines" JSONB NOT NULL, "amount" BIGINT NOT NULL, "vat" BIGINT NOT NULL DEFAULT 0, "reason" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SalesReturn_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "SalesReturn_factoryId_no_key" ON "SalesReturn"("factoryId", "no");
CREATE INDEX "SalesReturn_factoryId_invoiceId_idx" ON "SalesReturn"("factoryId", "invoiceId");
ALTER TABLE "Cheque" ADD COLUMN "note" TEXT, ADD COLUMN "doneDate" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "productId" UUID;
ALTER TABLE "FinishedMove" ADD COLUMN "note" TEXT;
CREATE INDEX "FinishedMove_factoryId_refId_idx" ON "FinishedMove"("factoryId", "refId");
ALTER TABLE "Invoice" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "LabourShare" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "LabourShare" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "LabourShare" TO karkhana_app;
ALTER TABLE "LabourShare" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "SalesReturn" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "SalesReturn" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "SalesReturn" TO karkhana_app;
ALTER TABLE "SalesReturn" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "LabourShare" ADD FOREIGN KEY ("factoryId", "runId") REFERENCES "WageRun"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "LabourShare" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "LabourShare" ADD FOREIGN KEY ("factoryId", "lotId") REFERENCES "Lot"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "SalesReturn" ADD FOREIGN KEY ("factoryId", "invoiceId") REFERENCES "Invoice"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "SalesReturn" ADD FOREIGN KEY ("factoryId", "partyId") REFERENCES "Party"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Quotation" ADD FOREIGN KEY ("factoryId", "productId") REFERENCES "Product"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
REVOKE UPDATE, DELETE ON "LabourShare" FROM karkhana_app;
