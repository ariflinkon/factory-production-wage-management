# Database

`node scripts/schema-doc.mjs` দিয়ে `schema.prisma` থেকে বানানো; হাতে বদলাবেন না। মোট 87টি টেবিল, তার 75টিতে `factoryId`।

- `factoryId` আছে এমন কারখানার টেবিলে Row Level Security চালু; app-এর user অন্য কারখানার সারি পায় না, ভুল query লিখলেও। Policy: `packages/db/prisma/migrations`, পাহারা: `rls.test.ts`।
- `LedgerEntry`, `StockMove`, `WorkEntry` শুধু যোগ হয়। বদল ও মোছা trigger দিয়ে বন্ধ; ভুল হলে `correctsId`-সহ নতুন সারি।
- টাকা পয়সায়, রেট ৳-এর ১/১০,০০০-এ (`…E4`), পরিমাণ ১/১,০০০-এ (`…M`), সবই পূর্ণ সংখ্যা। `…Enc` ঘর encrypted।

## প্ল্যাটফর্ম ও প্রবেশ

```mermaid
erDiagram
  PriceRow ||--o{ Subscription : priceId
  OwnerAccount ||--o{ Session : ownerId
  Device ||--o{ Session : deviceId
```

| টেবিল | ঘর |
|---|---|
| Factory | name, nameEn, kind, mode, ownerExternalId, phoneEnc, address, logoFile, settings, modules, setupStep, parentId, isDemo, status, lastSeenAt, deletedAt, purgeAt, locale |
| OwnerAccount | externalId, name, email, isAdmin, access, accessAt, locale |
| Subscription | source, licenseId, package, trial, workerLimit, termMonths, priceId, price, startsAt, endsAt, nextPackage, overLimitSince, features, status |
| SubscriptionEvent | kind, fromPackage, toPackage, amount, detail, by |
| PriceRow | package, workersUpTo, termMonths, price, version, active |
| Coupon | code, percent, amount, validTo, maxUses, used, active |
| PlatformSetting | key, value, updatedBy |
| FactoryTemplate | kind, name, nameEn, data, sort, active |
| LawVersion | from, source, data, note |
| MinimumWage | sector, grade, from, monthly, source |
| Announcement | title, body, from, to, active |
| PlatformAudit | by, action, detail |
| SupportAccess | askedBy, reason, status, expiresAt, decidedAt |
| Session | memberId, ownerId, tokenHash, client, kind, deviceId, lastSeenAt, expiresAt, revokedAt, userAgent |
| Device | name, client, secretHash, status, memberIds, pushToken, lastSeenAt, lastSyncAt, pendingCount, appVersion, wipedAt |
| LoginTicket | codeHash, kind, data, expiresAt, usedAt |
| PublicLink | tokenHash, kind, targetId, label, expiresAt, revokedAt, lastSeenAt, views |
| RateLimit | key, count, resetAt |
| SiteEvent | kind, path, day |

## মানুষ, হাজিরা ও ছুটি

```mermaid
erDiagram
  Worker ||--o{ Member : workerId
  Unit ||--o{ Team : unitId
  Unit ||--o{ Worker : unitId
  Team ||--o{ Worker : teamId
  Shift ||--o{ Worker : shiftId
  Worker ||--o{ WageStructure : workerId
  Worker ||--o{ WorkerDocument : workerId
  Worker ||--o{ Attendance : workerId
  Shift ||--o{ Attendance : shiftId
  Worker ||--o{ AttendanceEvent : workerId
  Worker ||--o{ LeaveRequest : workerId
  Worker ||--o{ LeaveOpening : workerId
  Worker ||--o{ IdleTime : workerId
  Worker ||--o{ Transfer : workerId
  Unit ||--o{ Transfer : fromUnitId
  Unit ||--o{ Transfer : toUnitId
```

| টেবিল | ঘর |
|---|---|
| Member | name, role, ownerId, workerId, teamIds, pinHash, pinFails, pinLockedUntil, active, notify, pushToken |
| Unit | name, address, active |
| Team | name, unitId, split, shares, active |
| Shift | name, start, end, breakMin, active |
| Worker | code, name, nameEn, unitId, teamId, shiftId, designation, grade, skills, kind, gender, birthDate, joinDate, leaveDate, leaveKind, status, wageType, payCycle, nidEnc, nidHash, mobileEnc, mobileHash, payMethod, payNumberEnc, emergencyEnc, guardianEnc, photoFile, fitnessCertFile, nightConsent, consentAt, consentBy, pfMember, isSample, anonymisedAt, importId, reviewFlags |
| WageStructure | workerId, from, basic, da, houseRent, medical, transport, food, dailyRate, hourlyRate, by |
| WorkerDocument | workerId, kind, file, name |
| Attendance | workerId, date, status, shiftId, inTime, outTime, lateMin, otMin, workedMin, conflict, source, by, runId |
| AttendanceEvent | workerId, date, data, deviceId, deviceAt, receivedAt, clockSkew, by, applied |
| Holiday | date, name, kind |
| LeaveRequest | workerId, type, from, to, days, reasonEnc, status, decidedBy, paid |
| LeaveOpening | workerId, type, year, days |
| IdleTime | date, workerId, reason, minutes, paid, runId, by |
| ImportBatch | kind, file, rows, created, errors, status, by |
| Transfer | workerId, fromUnitId, toUnitId, date, note, by |

## মজুরি ও ledger

```mermaid
erDiagram
  WageRun ||--o{ WorkEntry : runId
  WageRun ||--o{ LedgerEntry : runId
  WageRun ||--o{ WageSlip : runId
  WageRun ||--o{ WageCutUse : runId
  WageRun ||--o{ WagePayment : runId
  WageRun ||--o{ Settlement : runId
```

| টেবিল | ঘর |
|---|---|
| RateCard | productId, stepId, size, grade, from, rateE4, slabs, slabBasis, repairRateE4, status, proposedBy, approvedBy, note |
| WorkEntry | date, workerId, teamId, members, productId, stepId, size, lotId, bundleId, goodM, rejectM, repairM, rejectReason, kind, correctsId, status, rateMissing, flags, source, by, byName, deviceId, deviceAt, receivedAt, approvedBy, approvedAt, runId, reviewReason, note, photoFile, minutes |
| Loan | workerId, kind, date, amount, instalment, reason, status, pausedRunFrom, pausedRunTo, askedBy, approvedBy, overLimit, accountId, clientId |
| LedgerEntry | book, subjectId, date, amount, kind, refType, refId, correctsId, note, by, runId |
| WageRun | name, cycle, from, to, unitId, status, bonus, options, law, total, madeBy, checkedBy, approvedBy, approvedAt, payBy, returnReason, kind, lateLots |
| WageSlip | runId, workerId, worker, lines, gross, cuts, prior, loanCut, loans, net, carry, paid, attendance, warnings, previous |
| WageCut | workerId, date, kind, label, amount, reason, statement, approvedBy, status, left, illegal |
| WageCutUse | cutId, runId, amount |
| WagePayment | runId, slipId, workerId, date, amount, charge, method, accountId, status, trx, batchId, failReason, by |
| Dispute | workerId, date, about, text, status, answer, answeredBy, correctionId |
| Settlement | workerId, date, kind, data, status, payBy, by, runId |

## টাকা ও বিক্রি

```mermaid
erDiagram
  Party ||--o{ Expense : partyId
  Party ||--o{ Delivery : partyId
  Party ||--o{ Invoice : partyId
  Delivery ||--o{ Invoice : deliveryId
  Party ||--o{ Cheque : partyId
  Invoice ||--o{ SalesReturn : invoiceId
  Party ||--o{ SalesReturn : partyId
```

| টেবিল | ঘর |
|---|---|
| Party | kind, name, phoneEnc, address, creditLimit, active, isSample |
| Expense | date, category, amount, accountId, partyId, overhead, lotId, note, reversedAt |
| Delivery | no, partyId, orderId, date, lines, status, vehicle, note, cancelReason |
| Invoice | no, partyId, orderId, deliveryId, date, dueDate, lines, subtotal, discount, vatBp, vat, total, status, cancelReason |
| Cheque | direction, partyId, no, bank, date, amount, status, accountId, note, doneDate |
| PeriodClose | kind, period, closedBy, closedAt, reopenedBy, reopenReason, active |
| CashCount | accountId, date, counted, expected, note, by |
| SalesReturn | no, invoiceId, partyId, date, lines, amount, vat, reason |

## উৎপাদন ও মাল

```mermaid
erDiagram
  Product ||--o{ ProductStep : productId
  Step ||--o{ ProductStep : stepId
  Product ||--o{ Lot : productId
  Order ||--o{ Lot : orderId
  BomVersion ||--o{ Lot : bomVersionId
  Lot ||--o{ Bundle : lotId
  Order ||--o{ OrderLine : orderId
  Product ||--o{ OrderLine : productId
  Material ||--o{ StockMove : materialId
  Warehouse ||--o{ StockMove : warehouseId
  Lot ||--o{ StockMove : lotId
  Material ||--o{ StockRequest : materialId
  Lot ||--o{ StockRequest : lotId
  Product ||--o{ BomVersion : productId
  Lot ||--o{ SubJob : lotId
  Step ||--o{ SubJob : stepId
  Machine ||--o{ MachineLog : machineId
  Lot ||--o{ Assignment : lotId
  Step ||--o{ Assignment : stepId
  Machine ||--o{ Assignment : machineId
  Lot ||--o{ QualityNote : lotId
  Step ||--o{ QualityNote : stepId
  Product ||--o{ FinishedMove : productId
  Lot ||--o{ FinishedMove : lotId
  Product ||--o{ Quotation : productId
  Lot ||--o{ LabourShare : lotId
```

| টেবিল | ঘর |
|---|---|
| Product | name, nameEn, unit, sizes, colors, salePrice, active, isSample, sort |
| Step | name, nameEn, isSample, sort, active |
| ProductStep | productId, stepId, seq |
| Lot | code, productId, orderId, bomVersionId, unitId, qtyM, size, color, priority, status, pauseReason, startDate, dueDate, doneDate, parentId, contractAmount, contractTeamId, statusAt |
| Bundle | code, lotId, size, color, qtyM, active |
| SyncResult | clientId, kind, result |
| Balance | book, subjectId, amount, checkedAt |
| ReviewItem | kind, refType, refId, data, status, decision, decidedBy, decidedAt |
| AuditLog | at, by, byName, role, action, entity, entityId, before, after, selfApproved, client |
| PrivateView | at, by, byName, workerId, field |
| StoredFile | path, mime, size, purpose, private, subjectId, by |
| Order | code, partyId, date, dueDate, status, advance, discount, sampleStatus, samplePhoto, note, jobWork, cancelReason |
| OrderLine | orderId, productId, size, color, qtyM, price |
| Warehouse | name, unitId, active |
| Material | name, unit, lowM, perishable, conversions, active, isSample, partyId |
| StockMove | materialId, warehouseId, date, kind, qtyM, value, lotId, workerId, partyId, owned, batch, expiry, reason, refId, correctsId, by, flags |
| StockRequest | materialId, lotId, qtyM, status, by, byName |
| BomVersion | productId, size, version, lines, wasteBp, note |
| SubJob | partyId, lotId, stepId, direction, qtyM, rateE4, date, dueDate, goodM, rejectM, lostM, billed, status, materials |
| SubReturn | jobId, date, goodM, rejectM, lostM, by |
| Machine | name, code, unitId, serviceEveryDays, lastService, active |
| MachineLog | machineId, date, kind, minutes, cost, loss, litresM, note |
| IssuedItem | workerId, item, qty, date, returnedDate, condition |
| Assignment | lotId, stepId, workerId, teamId, machineId, date, targetM |
| QualityNote | date, lotId, stepId, workerId, reason, qtyM, repairCost, photoFile, note |
| Account | name, kind, number, active |
| FinishedMove | productId, size, color, lotId, date, qtyM, value, kind, refId, by, note |
| Quotation | no, partyName, date, data, cost, price, productId |
| Notification | at, memberId, kind, title, body, link, readAt, pushedAt |
| MessageLog | channel, to, body, status, cost, error |
| AiDraft | kind, input, output, status, by |
| Counter | key, value |
| ErasedPerson | workerId, code, at |
| LabourShare | runId, workerId, lotId, date, amount |
