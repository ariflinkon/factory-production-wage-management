-- দুই database user: app শুধু নিজের কারখানা দেখে, platform শুধু login/প্যাকেজ/অ্যাডমিনের টেবিল দেখে।
-- কেউই টেবিলের মালিক নয়, কারও BYPASSRLS নেই। Role দুটি scripts/db-setup.mjs বানায়।
GRANT USAGE ON SCHEMA public TO karkhana_app, karkhana_platform;

CREATE FUNCTION current_factory() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.factory_id', true), '')::uuid $$;

ALTER TABLE "Member" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Member" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Member" TO karkhana_app;
ALTER TABLE "Member" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Unit" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Unit" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Unit" TO karkhana_app;
ALTER TABLE "Unit" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Team" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Team" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Team" TO karkhana_app;
ALTER TABLE "Team" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Shift" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Shift" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Shift" TO karkhana_app;
ALTER TABLE "Shift" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Worker" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Worker" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Worker" TO karkhana_app;
ALTER TABLE "Worker" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WageStructure" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "WageStructure" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "WageStructure" TO karkhana_app;
ALTER TABLE "WageStructure" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WorkerDocument" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "WorkerDocument" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "WorkerDocument" TO karkhana_app;
ALTER TABLE "WorkerDocument" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Attendance" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Attendance" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Attendance" TO karkhana_app;
ALTER TABLE "Attendance" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "AttendanceEvent" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "AttendanceEvent" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "AttendanceEvent" TO karkhana_app;
ALTER TABLE "AttendanceEvent" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Holiday" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Holiday" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Holiday" TO karkhana_app;
ALTER TABLE "Holiday" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "LeaveRequest" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "LeaveRequest" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "LeaveRequest" TO karkhana_app;
ALTER TABLE "LeaveRequest" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "LeaveOpening" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "LeaveOpening" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "LeaveOpening" TO karkhana_app;
ALTER TABLE "LeaveOpening" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Product" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Product" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Product" TO karkhana_app;
ALTER TABLE "Product" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Step" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Step" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Step" TO karkhana_app;
ALTER TABLE "Step" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "ProductStep" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "ProductStep" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "ProductStep" TO karkhana_app;
ALTER TABLE "ProductStep" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "RateCard" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "RateCard" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "RateCard" TO karkhana_app;
ALTER TABLE "RateCard" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Lot" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Lot" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Lot" TO karkhana_app;
ALTER TABLE "Lot" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Bundle" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Bundle" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Bundle" TO karkhana_app;
ALTER TABLE "Bundle" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WorkEntry" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "WorkEntry" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "WorkEntry" TO karkhana_app;
ALTER TABLE "WorkEntry" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "SyncResult" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "SyncResult" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "SyncResult" TO karkhana_app;
ALTER TABLE "SyncResult" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "IdleTime" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "IdleTime" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "IdleTime" TO karkhana_app;
ALTER TABLE "IdleTime" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Loan" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Loan" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Loan" TO karkhana_app;
ALTER TABLE "Loan" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "LedgerEntry" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "LedgerEntry" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "LedgerEntry" TO karkhana_app;
ALTER TABLE "LedgerEntry" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Balance" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Balance" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Balance" TO karkhana_app;
ALTER TABLE "Balance" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WageRun" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "WageRun" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "WageRun" TO karkhana_app;
ALTER TABLE "WageRun" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WageSlip" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "WageSlip" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "WageSlip" TO karkhana_app;
ALTER TABLE "WageSlip" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WageCut" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "WageCut" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "WageCut" TO karkhana_app;
ALTER TABLE "WageCut" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WageCutUse" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "WageCutUse" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "WageCutUse" TO karkhana_app;
ALTER TABLE "WageCutUse" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WagePayment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "WagePayment" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "WagePayment" TO karkhana_app;
ALTER TABLE "WagePayment" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Dispute" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Dispute" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Dispute" TO karkhana_app;
ALTER TABLE "Dispute" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Settlement" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Settlement" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Settlement" TO karkhana_app;
ALTER TABLE "Settlement" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "ReviewItem" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "ReviewItem" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "ReviewItem" TO karkhana_app;
ALTER TABLE "ReviewItem" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "AuditLog" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "AuditLog" TO karkhana_app;
ALTER TABLE "AuditLog" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "PrivateView" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "PrivateView" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "PrivateView" TO karkhana_app;
ALTER TABLE "PrivateView" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "ImportBatch" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "ImportBatch" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "ImportBatch" TO karkhana_app;
ALTER TABLE "ImportBatch" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "StoredFile" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "StoredFile" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "StoredFile" TO karkhana_app;
ALTER TABLE "StoredFile" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Party" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Party" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Party" TO karkhana_app;
ALTER TABLE "Party" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Order" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Order" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Order" TO karkhana_app;
ALTER TABLE "Order" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "OrderLine" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "OrderLine" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "OrderLine" TO karkhana_app;
ALTER TABLE "OrderLine" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Warehouse" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Warehouse" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Warehouse" TO karkhana_app;
ALTER TABLE "Warehouse" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Material" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Material" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Material" TO karkhana_app;
ALTER TABLE "Material" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "StockMove" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "StockMove" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "StockMove" TO karkhana_app;
ALTER TABLE "StockMove" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "StockRequest" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "StockRequest" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "StockRequest" TO karkhana_app;
ALTER TABLE "StockRequest" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "BomVersion" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "BomVersion" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "BomVersion" TO karkhana_app;
ALTER TABLE "BomVersion" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "SubJob" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "SubJob" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "SubJob" TO karkhana_app;
ALTER TABLE "SubJob" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "SubReturn" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "SubReturn" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "SubReturn" TO karkhana_app;
ALTER TABLE "SubReturn" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Machine" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Machine" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Machine" TO karkhana_app;
ALTER TABLE "Machine" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "MachineLog" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "MachineLog" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "MachineLog" TO karkhana_app;
ALTER TABLE "MachineLog" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "IssuedItem" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "IssuedItem" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "IssuedItem" TO karkhana_app;
ALTER TABLE "IssuedItem" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Assignment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Assignment" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Assignment" TO karkhana_app;
ALTER TABLE "Assignment" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "QualityNote" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "QualityNote" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "QualityNote" TO karkhana_app;
ALTER TABLE "QualityNote" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Account" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Account" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Account" TO karkhana_app;
ALTER TABLE "Account" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Expense" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Expense" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Expense" TO karkhana_app;
ALTER TABLE "Expense" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Delivery" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Delivery" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Delivery" TO karkhana_app;
ALTER TABLE "Delivery" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Invoice" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Invoice" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Invoice" TO karkhana_app;
ALTER TABLE "Invoice" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "FinishedMove" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "FinishedMove" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "FinishedMove" TO karkhana_app;
ALTER TABLE "FinishedMove" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Cheque" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Cheque" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Cheque" TO karkhana_app;
ALTER TABLE "Cheque" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Quotation" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Quotation" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Quotation" TO karkhana_app;
ALTER TABLE "Quotation" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "PeriodClose" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "PeriodClose" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "PeriodClose" TO karkhana_app;
ALTER TABLE "PeriodClose" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "CashCount" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "CashCount" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "CashCount" TO karkhana_app;
ALTER TABLE "CashCount" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Notification" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Notification" TO karkhana_app;
ALTER TABLE "Notification" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "MessageLog" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "MessageLog" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "MessageLog" TO karkhana_app;
ALTER TABLE "MessageLog" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "AiDraft" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "AiDraft" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "AiDraft" TO karkhana_app;
ALTER TABLE "AiDraft" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Counter" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "Counter" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Counter" TO karkhana_app;
ALTER TABLE "Counter" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "ErasedPerson" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON "ErasedPerson" TO karkhana_app USING ("factoryId" = current_factory()) WITH CHECK ("factoryId" = current_factory());
GRANT SELECT, INSERT, UPDATE, DELETE ON "ErasedPerson" TO karkhana_app;
ALTER TABLE "ErasedPerson" ADD FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") DEFERRABLE INITIALLY IMMEDIATE;

-- অন্য কারখানার সারির সঙ্গে জোড়া লাগানো যাবে না: সম্পর্কও (factoryId, id) ধরে
ALTER TABLE "Account" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Bundle" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Delivery" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Lot" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Machine" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Material" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Order" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Party" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Product" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Shift" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Step" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "SubJob" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Team" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Unit" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "WageCut" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "WageRun" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "WageSlip" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Warehouse" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Worker" ADD UNIQUE ("factoryId", "id");
ALTER TABLE "Member" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Team" ADD FOREIGN KEY ("factoryId", "unitId") REFERENCES "Unit"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Worker" ADD FOREIGN KEY ("factoryId", "teamId") REFERENCES "Team"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Worker" ADD FOREIGN KEY ("factoryId", "unitId") REFERENCES "Unit"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Worker" ADD FOREIGN KEY ("factoryId", "shiftId") REFERENCES "Shift"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WageStructure" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WorkerDocument" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Attendance" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Attendance" ADD FOREIGN KEY ("factoryId", "shiftId") REFERENCES "Shift"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Attendance" ADD FOREIGN KEY ("factoryId", "runId") REFERENCES "WageRun"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "AttendanceEvent" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "LeaveRequest" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "LeaveOpening" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "ProductStep" ADD FOREIGN KEY ("factoryId", "productId") REFERENCES "Product"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "ProductStep" ADD FOREIGN KEY ("factoryId", "stepId") REFERENCES "Step"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "RateCard" ADD FOREIGN KEY ("factoryId", "productId") REFERENCES "Product"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "RateCard" ADD FOREIGN KEY ("factoryId", "stepId") REFERENCES "Step"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Lot" ADD FOREIGN KEY ("factoryId", "productId") REFERENCES "Product"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Lot" ADD FOREIGN KEY ("factoryId", "unitId") REFERENCES "Unit"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Lot" ADD FOREIGN KEY ("factoryId", "orderId") REFERENCES "Order"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Bundle" ADD FOREIGN KEY ("factoryId", "lotId") REFERENCES "Lot"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WorkEntry" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WorkEntry" ADD FOREIGN KEY ("factoryId", "productId") REFERENCES "Product"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WorkEntry" ADD FOREIGN KEY ("factoryId", "stepId") REFERENCES "Step"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WorkEntry" ADD FOREIGN KEY ("factoryId", "lotId") REFERENCES "Lot"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WorkEntry" ADD FOREIGN KEY ("factoryId", "bundleId") REFERENCES "Bundle"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WorkEntry" ADD FOREIGN KEY ("factoryId", "teamId") REFERENCES "Team"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WorkEntry" ADD FOREIGN KEY ("factoryId", "runId") REFERENCES "WageRun"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "IdleTime" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "IdleTime" ADD FOREIGN KEY ("factoryId", "runId") REFERENCES "WageRun"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Loan" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Loan" ADD FOREIGN KEY ("factoryId", "accountId") REFERENCES "Account"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "LedgerEntry" ADD FOREIGN KEY ("factoryId", "runId") REFERENCES "WageRun"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WageRun" ADD FOREIGN KEY ("factoryId", "unitId") REFERENCES "Unit"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WageSlip" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WageSlip" ADD FOREIGN KEY ("factoryId", "runId") REFERENCES "WageRun"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WageCut" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WageCutUse" ADD FOREIGN KEY ("factoryId", "runId") REFERENCES "WageRun"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WageCutUse" ADD FOREIGN KEY ("factoryId", "cutId") REFERENCES "WageCut"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WagePayment" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WagePayment" ADD FOREIGN KEY ("factoryId", "runId") REFERENCES "WageRun"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WagePayment" ADD FOREIGN KEY ("factoryId", "slipId") REFERENCES "WageSlip"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "WagePayment" ADD FOREIGN KEY ("factoryId", "accountId") REFERENCES "Account"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Dispute" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Settlement" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Settlement" ADD FOREIGN KEY ("factoryId", "runId") REFERENCES "WageRun"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "PrivateView" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Order" ADD FOREIGN KEY ("factoryId", "partyId") REFERENCES "Party"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "OrderLine" ADD FOREIGN KEY ("factoryId", "productId") REFERENCES "Product"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "OrderLine" ADD FOREIGN KEY ("factoryId", "orderId") REFERENCES "Order"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Warehouse" ADD FOREIGN KEY ("factoryId", "unitId") REFERENCES "Unit"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Material" ADD FOREIGN KEY ("factoryId", "partyId") REFERENCES "Party"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "StockMove" ADD FOREIGN KEY ("factoryId", "lotId") REFERENCES "Lot"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "StockMove" ADD FOREIGN KEY ("factoryId", "materialId") REFERENCES "Material"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "StockMove" ADD FOREIGN KEY ("factoryId", "warehouseId") REFERENCES "Warehouse"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "StockMove" ADD FOREIGN KEY ("factoryId", "partyId") REFERENCES "Party"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "StockRequest" ADD FOREIGN KEY ("factoryId", "lotId") REFERENCES "Lot"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "StockRequest" ADD FOREIGN KEY ("factoryId", "materialId") REFERENCES "Material"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "BomVersion" ADD FOREIGN KEY ("factoryId", "productId") REFERENCES "Product"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "SubJob" ADD FOREIGN KEY ("factoryId", "stepId") REFERENCES "Step"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "SubJob" ADD FOREIGN KEY ("factoryId", "lotId") REFERENCES "Lot"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "SubJob" ADD FOREIGN KEY ("factoryId", "partyId") REFERENCES "Party"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "SubReturn" ADD FOREIGN KEY ("factoryId", "jobId") REFERENCES "SubJob"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Machine" ADD FOREIGN KEY ("factoryId", "unitId") REFERENCES "Unit"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "MachineLog" ADD FOREIGN KEY ("factoryId", "machineId") REFERENCES "Machine"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "IssuedItem" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Assignment" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Assignment" ADD FOREIGN KEY ("factoryId", "stepId") REFERENCES "Step"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Assignment" ADD FOREIGN KEY ("factoryId", "lotId") REFERENCES "Lot"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Assignment" ADD FOREIGN KEY ("factoryId", "teamId") REFERENCES "Team"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Assignment" ADD FOREIGN KEY ("factoryId", "machineId") REFERENCES "Machine"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "QualityNote" ADD FOREIGN KEY ("factoryId", "workerId") REFERENCES "Worker"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "QualityNote" ADD FOREIGN KEY ("factoryId", "stepId") REFERENCES "Step"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "QualityNote" ADD FOREIGN KEY ("factoryId", "lotId") REFERENCES "Lot"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Expense" ADD FOREIGN KEY ("factoryId", "lotId") REFERENCES "Lot"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Expense" ADD FOREIGN KEY ("factoryId", "partyId") REFERENCES "Party"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Expense" ADD FOREIGN KEY ("factoryId", "accountId") REFERENCES "Account"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Delivery" ADD FOREIGN KEY ("factoryId", "partyId") REFERENCES "Party"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Delivery" ADD FOREIGN KEY ("factoryId", "orderId") REFERENCES "Order"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Invoice" ADD FOREIGN KEY ("factoryId", "partyId") REFERENCES "Party"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Invoice" ADD FOREIGN KEY ("factoryId", "orderId") REFERENCES "Order"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Invoice" ADD FOREIGN KEY ("factoryId", "deliveryId") REFERENCES "Delivery"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "FinishedMove" ADD FOREIGN KEY ("factoryId", "productId") REFERENCES "Product"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "FinishedMove" ADD FOREIGN KEY ("factoryId", "lotId") REFERENCES "Lot"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Cheque" ADD FOREIGN KEY ("factoryId", "partyId") REFERENCES "Party"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "Cheque" ADD FOREIGN KEY ("factoryId", "accountId") REFERENCES "Account"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "CashCount" ADD FOREIGN KEY ("factoryId", "accountId") REFERENCES "Account"("factoryId", "id") DEFERRABLE INITIALLY IMMEDIATE;

-- Append-only: app user-এর বদলানো বা মোছার অধিকারই নেই
REVOKE UPDATE, DELETE ON "LedgerEntry", "StockMove", "FinishedMove", "AttendanceEvent", "AuditLog", "PrivateView", "SubReturn", "WageCutUse" FROM karkhana_app;
REVOKE DELETE ON "WorkEntry", "WageRun", "WagePayment", "Loan", "Invoice", "Delivery", "WageCut", "Attendance", "Dispute", "ErasedPerson", "Expense" FROM karkhana_app;

CREATE FUNCTION guard_work_entry() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW."date", NEW."workerId", NEW."teamId", NEW."members"::text, NEW."productId", NEW."stepId", NEW."size", NEW."lotId", NEW."bundleId", NEW."goodM", NEW."rejectM", NEW."repairM", NEW."kind", NEW."correctsId", NEW."factoryId")
     IS DISTINCT FROM
     (OLD."date", OLD."workerId", OLD."teamId", OLD."members"::text, OLD."productId", OLD."stepId", OLD."size", OLD."lotId", OLD."bundleId", OLD."goodM", OLD."rejectM", OLD."repairM", OLD."kind", OLD."correctsId", OLD."factoryId") THEN
    RAISE EXCEPTION 'WorkEntry is append-only: add a correction' USING ERRCODE = 'KH001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER work_entry_guard BEFORE UPDATE ON "WorkEntry" FOR EACH ROW EXECUTE FUNCTION guard_work_entry();

-- অনুমোদনের পর স্লিপের অঙ্ক বদলানো বা মোছা যায় না
CREATE FUNCTION guard_slip() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
  SELECT "status" INTO st FROM "WageRun" WHERE "id" = OLD."runId";
  IF st IN ('approved', 'part_paid', 'paid', 'locked') AND (TG_OP = 'DELETE' OR
     (NEW."lines"::text, NEW."gross", NEW."cuts", NEW."prior", NEW."loanCut", NEW."net", NEW."carry", NEW."workerId", NEW."runId")
     IS DISTINCT FROM (OLD."lines"::text, OLD."gross", OLD."cuts", OLD."prior", OLD."loanCut", OLD."net", OLD."carry", OLD."workerId", OLD."runId")) THEN
    RAISE EXCEPTION 'WageSlip is locked' USING ERRCODE = 'KH002';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER slip_guard BEFORE UPDATE OR DELETE ON "WageSlip" FOR EACH ROW EXECUTE FUNCTION guard_slip();

-- জমা রাখা ব্যালান্স একই transaction-এ ledger-এর সঙ্গে চলে; প্রতি রাতে আবার মেলানো হয়
CREATE FUNCTION bump_balance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "Balance" ("id", "factoryId", "book", "subjectId", "amount") VALUES (gen_random_uuid(), NEW."factoryId", NEW."book", NEW."subjectId", NEW."amount")
  ON CONFLICT ("factoryId", "book", "subjectId") DO UPDATE SET "amount" = "Balance"."amount" + EXCLUDED."amount";
  RETURN NEW;
END $$;
CREATE TRIGGER ledger_balance AFTER INSERT ON "LedgerEntry" FOR EACH ROW EXECUTE FUNCTION bump_balance();

-- একই বান্ডিল ও ধাপ দুবার মজুরিতে যেতে পারে না
CREATE UNIQUE INDEX work_bundle_once ON "WorkEntry" ("factoryId", "bundleId", "stepId") WHERE "bundleId" IS NOT NULL AND "kind" = 'work' AND "status" NOT IN ('review', 'returned', 'corrected');

-- app user: নিজের কারখানার সারি ও সবার জন্য এক এমন তালিকা
ALTER TABLE "Factory" ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON "Factory" TO karkhana_app USING ("id" = current_factory()) WITH CHECK ("id" = current_factory());
CREATE POLICY platform ON "Factory" TO karkhana_platform USING (true) WITH CHECK (true);
GRANT SELECT ON "Factory" TO karkhana_app;
GRANT UPDATE ("name", "nameEn", "kind", "mode", "phoneEnc", "address", "logoFile", "settings", "modules", "setupStep", "locale") ON "Factory" TO karkhana_app;
ALTER TABLE "Subscription" ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON "Subscription" TO karkhana_app USING ("factoryId" = current_factory());
CREATE POLICY platform ON "Subscription" TO karkhana_platform USING (true) WITH CHECK (true);
GRANT SELECT ON "Subscription" TO karkhana_app;
ALTER TABLE "SupportAccess" ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON "SupportAccess" TO karkhana_app USING ("factoryId" = current_factory());
CREATE POLICY platform ON "SupportAccess" TO karkhana_platform USING (true) WITH CHECK (true);
GRANT SELECT ON "SupportAccess" TO karkhana_app;
GRANT SELECT ON "PlatformSetting", "FactoryTemplate", "LawVersion", "MinimumWage", "Announcement" TO karkhana_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Factory", "OwnerAccount", "Subscription", "SubscriptionEvent", "PriceRow", "Coupon", "PlatformSetting", "FactoryTemplate", "LawVersion", "MinimumWage", "Announcement", "PlatformAudit", "SupportAccess", "Session", "Device", "LoginTicket", "PublicLink", "RateLimit", "SiteEvent" TO karkhana_platform;
REVOKE UPDATE, DELETE ON "PlatformAudit", "SubscriptionEvent" FROM karkhana_platform;

-- অ্যাডমিন রিপোর্ট: শুধু গণনা, কোনো নাম বা টাকা নয়
CREATE FUNCTION factory_usage(p_from text, p_to text) RETURNS TABLE ("factoryId" uuid, "activeWorkers" bigint, "entries" bigint, "lastEntry" timestamp) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT f."id",
    (SELECT count(DISTINCT w) FROM (
       SELECT a."workerId" w FROM "Attendance" a WHERE a."factoryId" = f."id" AND a."date" BETWEEN p_from AND p_to AND a."status" IN ('present', 'half')
       UNION SELECT e."workerId" FROM "WorkEntry" e WHERE e."factoryId" = f."id" AND e."date" BETWEEN p_from AND p_to AND e."workerId" IS NOT NULL
       UNION SELECT (m->>'workerId')::uuid FROM "WorkEntry" e, jsonb_array_elements(e."members") m WHERE e."factoryId" = f."id" AND e."date" BETWEEN p_from AND p_to AND jsonb_typeof(e."members") = 'array') q),
    (SELECT count(*) FROM "WorkEntry" e WHERE e."factoryId" = f."id" AND e."date" BETWEEN p_from AND p_to),
    (SELECT max(e."receivedAt") FROM "WorkEntry" e WHERE e."factoryId" = f."id")
  FROM "Factory" f $$;
CREATE FUNCTION client_usage(p_factory uuid) RETURNS TABLE ("client" text, "actions" bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(a."client", 'web'), count(*) FROM "AuditLog" a WHERE a."factoryId" = p_factory GROUP BY 1 $$;

-- account মোছা: কারখানার সব সারি একসাথে
CREATE FUNCTION purge_factory(p_factory uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "Factory" WHERE "id" = p_factory AND "purgeAt" IS NOT NULL AND "purgeAt" <= now()) THEN RAISE EXCEPTION 'factory is not due for purge'; END IF;
  SET CONSTRAINTS ALL DEFERRED;
  UPDATE "WageRun" SET "status" = 'cancelled' WHERE "factoryId" = p_factory;
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'factoryId' WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND c.relname <> 'PlatformAudit' LOOP
    EXECUTE format('DELETE FROM %I WHERE "factoryId" = $1', t) USING p_factory;
  END LOOP;
  DELETE FROM "Factory" WHERE "id" = p_factory;
END $$;
REVOKE ALL ON FUNCTION factory_usage(text, text), client_usage(uuid), purge_factory(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION factory_usage(text, text), client_usage(uuid), purge_factory(uuid) TO karkhana_platform;
