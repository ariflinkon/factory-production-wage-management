-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Factory" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'sewing',
    "mode" TEXT NOT NULL DEFAULT 'simple',
    "ownerExternalId" TEXT NOT NULL,
    "phoneEnc" TEXT,
    "address" TEXT,
    "logoFile" TEXT,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "modules" JSONB NOT NULL DEFAULT '[]',
    "setupStep" INTEGER NOT NULL DEFAULT 0,
    "parentId" UUID,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'active',
    "lastSeenAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "purgeAt" TIMESTAMP(3),
    "locale" TEXT NOT NULL DEFAULT 'bn',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Factory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnerAccount" (
    "id" UUID NOT NULL,
    "externalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,
    "access" JSONB,
    "accessAt" TIMESTAMP(3),
    "locale" TEXT NOT NULL DEFAULT 'bn',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OwnerAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'geckox',
    "licenseId" TEXT,
    "package" TEXT NOT NULL DEFAULT 'both',
    "trial" BOOLEAN NOT NULL DEFAULT true,
    "workerLimit" INTEGER,
    "termMonths" INTEGER NOT NULL DEFAULT 1,
    "priceId" UUID,
    "price" BIGINT NOT NULL DEFAULT 0,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "nextPackage" TEXT,
    "overLimitSince" TIMESTAMP(3),
    "features" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionEvent" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "fromPackage" TEXT,
    "toPackage" TEXT,
    "amount" BIGINT NOT NULL DEFAULT 0,
    "detail" JSONB NOT NULL DEFAULT '{}',
    "by" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceRow" (
    "id" UUID NOT NULL,
    "package" TEXT NOT NULL,
    "workersUpTo" INTEGER NOT NULL,
    "termMonths" INTEGER NOT NULL,
    "price" BIGINT NOT NULL,
    "version" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Coupon" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "percent" INTEGER NOT NULL DEFAULT 0,
    "amount" BIGINT NOT NULL DEFAULT 0,
    "validTo" TEXT,
    "maxUses" INTEGER,
    "used" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformSetting" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactoryTemplate" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FactoryTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LawVersion" (
    "id" UUID NOT NULL,
    "from" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LawVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MinimumWage" (
    "id" UUID NOT NULL,
    "sector" TEXT NOT NULL,
    "grade" TEXT NOT NULL,
    "from" TEXT NOT NULL,
    "monthly" BIGINT NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MinimumWage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Announcement" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "from" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformAudit" (
    "id" UUID NOT NULL,
    "by" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "factoryId" UUID,
    "detail" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportAccess" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "askedBy" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'asked',
    "expiresAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "factoryId" UUID,
    "memberId" UUID,
    "ownerId" UUID,
    "tokenHash" TEXT NOT NULL,
    "client" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'member',
    "deviceId" UUID,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Device" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "client" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "memberIds" JSONB NOT NULL DEFAULT '[]',
    "pushToken" TEXT,
    "lastSeenAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),
    "pendingCount" INTEGER NOT NULL DEFAULT 0,
    "appVersion" TEXT,
    "wipedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Device_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginTicket" (
    "id" UUID NOT NULL,
    "codeHash" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicLink" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "targetId" UUID NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3),
    "views" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimit" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteEvent" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "path" TEXT,
    "day" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Member" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "ownerId" UUID,
    "workerId" UUID,
    "teamIds" JSONB NOT NULL DEFAULT '[]',
    "pinHash" TEXT,
    "pinFails" INTEGER NOT NULL DEFAULT 0,
    "pinLockedUntil" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notify" JSONB NOT NULL DEFAULT '{}',
    "pushToken" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Unit" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Unit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Team" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "unitId" UUID,
    "split" TEXT NOT NULL DEFAULT 'equal',
    "shares" JSONB NOT NULL DEFAULT '{}',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Shift" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "start" TEXT NOT NULL,
    "end" TEXT NOT NULL,
    "breakMin" INTEGER NOT NULL DEFAULT 60,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Shift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Worker" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT,
    "unitId" UUID,
    "teamId" UUID,
    "shiftId" UUID,
    "designation" TEXT,
    "grade" TEXT,
    "skills" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'permanent',
    "gender" TEXT,
    "birthDate" TEXT,
    "joinDate" TEXT NOT NULL,
    "leaveDate" TEXT,
    "leaveKind" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "wageType" TEXT NOT NULL DEFAULT 'piece',
    "payCycle" TEXT NOT NULL DEFAULT 'weekly',
    "nidEnc" TEXT,
    "nidHash" TEXT,
    "mobileEnc" TEXT,
    "mobileHash" TEXT,
    "payMethod" TEXT NOT NULL DEFAULT 'cash',
    "payNumberEnc" TEXT,
    "emergencyEnc" TEXT,
    "guardianEnc" TEXT,
    "photoFile" TEXT,
    "fitnessCertFile" TEXT,
    "nightConsent" BOOLEAN NOT NULL DEFAULT false,
    "consentAt" TIMESTAMP(3),
    "consentBy" TEXT,
    "pfMember" BOOLEAN NOT NULL DEFAULT false,
    "isSample" BOOLEAN NOT NULL DEFAULT false,
    "anonymisedAt" TIMESTAMP(3),
    "importId" UUID,
    "reviewFlags" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Worker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WageStructure" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "from" TEXT NOT NULL,
    "basic" BIGINT,
    "da" BIGINT NOT NULL DEFAULT 0,
    "houseRent" BIGINT NOT NULL DEFAULT 0,
    "medical" BIGINT NOT NULL DEFAULT 0,
    "transport" BIGINT NOT NULL DEFAULT 0,
    "food" BIGINT NOT NULL DEFAULT 0,
    "dailyRate" BIGINT,
    "hourlyRate" BIGINT,
    "by" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WageStructure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerDocument" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "file" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkerDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attendance" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "shiftId" UUID,
    "inTime" TEXT,
    "outTime" TEXT,
    "lateMin" INTEGER NOT NULL DEFAULT 0,
    "otMin" INTEGER NOT NULL DEFAULT 0,
    "workedMin" INTEGER NOT NULL DEFAULT 0,
    "conflict" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'app',
    "by" TEXT,
    "runId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceEvent" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "deviceId" UUID,
    "deviceAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clockSkew" BOOLEAN NOT NULL DEFAULT false,
    "by" TEXT,
    "applied" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Holiday" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'festival',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Holiday_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeaveRequest" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "from" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "days" INTEGER NOT NULL,
    "reasonEnc" TEXT,
    "status" TEXT NOT NULL DEFAULT 'asked',
    "decidedBy" TEXT,
    "paid" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaveRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeaveOpening" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "days" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaveOpening_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT,
    "unit" TEXT NOT NULL DEFAULT 'পিস',
    "sizes" JSONB NOT NULL DEFAULT '[]',
    "colors" JSONB NOT NULL DEFAULT '[]',
    "salePrice" BIGINT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "isSample" BOOLEAN NOT NULL DEFAULT false,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Step" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT,
    "isSample" BOOLEAN NOT NULL DEFAULT false,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Step_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductStep" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "stepId" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateCard" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "stepId" UUID NOT NULL,
    "size" TEXT,
    "grade" TEXT,
    "from" TEXT NOT NULL,
    "rateE4" INTEGER NOT NULL,
    "slabs" JSONB,
    "slabBasis" TEXT NOT NULL DEFAULT 'day',
    "repairRateE4" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'approved',
    "proposedBy" TEXT,
    "approvedBy" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RateCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lot" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "productId" UUID NOT NULL,
    "orderId" UUID,
    "bomVersionId" UUID,
    "unitId" UUID,
    "qtyM" BIGINT NOT NULL,
    "size" TEXT,
    "color" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'created',
    "pauseReason" TEXT,
    "startDate" TEXT,
    "dueDate" TEXT,
    "doneDate" TEXT,
    "parentId" UUID,
    "contractAmount" BIGINT,
    "contractTeamId" UUID,
    "statusAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Lot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bundle" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "lotId" UUID NOT NULL,
    "size" TEXT,
    "color" TEXT,
    "qtyM" BIGINT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Bundle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkEntry" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "workerId" UUID,
    "teamId" UUID,
    "members" JSONB,
    "productId" UUID NOT NULL,
    "stepId" UUID NOT NULL,
    "size" TEXT,
    "lotId" UUID,
    "bundleId" UUID,
    "goodM" BIGINT NOT NULL,
    "rejectM" BIGINT NOT NULL DEFAULT 0,
    "repairM" BIGINT NOT NULL DEFAULT 0,
    "rejectReason" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'work',
    "correctsId" UUID,
    "status" TEXT NOT NULL DEFAULT 'submitted',
    "rateMissing" BOOLEAN NOT NULL DEFAULT false,
    "flags" JSONB NOT NULL DEFAULT '[]',
    "source" TEXT NOT NULL DEFAULT 'app',
    "by" TEXT,
    "byName" TEXT,
    "deviceId" UUID,
    "deviceAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "runId" UUID,
    "reviewReason" TEXT,
    "note" TEXT,
    "photoFile" TEXT,
    "minutes" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncResult" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SyncResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdleTime" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "workerId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "paid" BOOLEAN NOT NULL DEFAULT false,
    "runId" UUID,
    "by" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdleTime_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Loan" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'advance',
    "date" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "instalment" BIGINT NOT NULL,
    "reason" TEXT,
    "status" TEXT NOT NULL DEFAULT 'asked',
    "pausedRunFrom" TEXT,
    "pausedRunTo" TEXT,
    "askedBy" TEXT,
    "approvedBy" TEXT,
    "overLimit" BOOLEAN NOT NULL DEFAULT false,
    "accountId" UUID,
    "clientId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Loan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerEntry" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "book" TEXT NOT NULL,
    "subjectId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "kind" TEXT NOT NULL,
    "refType" TEXT,
    "refId" UUID,
    "correctsId" UUID,
    "note" TEXT,
    "by" TEXT,
    "runId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Balance" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "book" TEXT NOT NULL,
    "subjectId" UUID NOT NULL,
    "amount" BIGINT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Balance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WageRun" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "cycle" TEXT NOT NULL,
    "from" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "unitId" UUID,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "bonus" JSONB NOT NULL DEFAULT '[]',
    "options" JSONB NOT NULL DEFAULT '{}',
    "law" JSONB,
    "total" BIGINT NOT NULL DEFAULT 0,
    "madeBy" TEXT,
    "checkedBy" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "payBy" TEXT,
    "returnReason" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'regular',
    "lateLots" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WageRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WageSlip" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "worker" JSONB NOT NULL,
    "lines" JSONB NOT NULL,
    "gross" BIGINT NOT NULL,
    "cuts" BIGINT NOT NULL,
    "prior" BIGINT NOT NULL,
    "loanCut" BIGINT NOT NULL,
    "loans" JSONB NOT NULL DEFAULT '[]',
    "net" BIGINT NOT NULL,
    "carry" BIGINT NOT NULL,
    "paid" BIGINT NOT NULL DEFAULT 0,
    "attendance" JSONB NOT NULL DEFAULT '{}',
    "warnings" JSONB NOT NULL DEFAULT '[]',
    "previous" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WageSlip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WageCut" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "reason" TEXT,
    "statement" TEXT,
    "approvedBy" TEXT,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "left" BIGINT NOT NULL,
    "illegal" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WageCut_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WageCutUse" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "cutId" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "amount" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WageCutUse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WagePayment" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "runId" UUID,
    "slipId" UUID,
    "workerId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "charge" BIGINT NOT NULL DEFAULT 0,
    "method" TEXT NOT NULL,
    "accountId" UUID,
    "status" TEXT NOT NULL DEFAULT 'paid',
    "trx" TEXT,
    "batchId" UUID,
    "failReason" TEXT,
    "by" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WagePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dispute" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "about" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "answer" TEXT,
    "answeredBy" TEXT,
    "correctionId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Dispute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Settlement" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "payBy" TEXT,
    "by" TEXT,
    "runId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Settlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReviewItem" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "refType" TEXT NOT NULL,
    "refId" UUID,
    "data" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "decision" TEXT,
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "by" TEXT,
    "byName" TEXT,
    "role" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "selfApproved" BOOLEAN NOT NULL DEFAULT false,
    "client" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrivateView" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "by" TEXT NOT NULL,
    "byName" TEXT,
    "workerId" UUID NOT NULL,
    "field" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrivateView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportBatch" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "file" TEXT NOT NULL,
    "rows" INTEGER NOT NULL,
    "created" JSONB NOT NULL DEFAULT '[]',
    "errors" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'done',
    "by" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoredFile" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "path" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "purpose" TEXT NOT NULL,
    "private" BOOLEAN NOT NULL DEFAULT true,
    "subjectId" UUID,
    "by" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoredFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Party" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phoneEnc" TEXT,
    "address" TEXT,
    "creditLimit" BIGINT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "isSample" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Party_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "partyId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "dueDate" TEXT,
    "status" TEXT NOT NULL DEFAULT 'quotation',
    "advance" BIGINT NOT NULL DEFAULT 0,
    "discount" BIGINT NOT NULL DEFAULT 0,
    "sampleStatus" TEXT NOT NULL DEFAULT 'none',
    "samplePhoto" TEXT,
    "note" TEXT,
    "jobWork" BOOLEAN NOT NULL DEFAULT false,
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderLine" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "size" TEXT,
    "color" TEXT,
    "qtyM" BIGINT NOT NULL,
    "price" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Warehouse" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "unitId" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Material" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "lowM" BIGINT NOT NULL DEFAULT 0,
    "perishable" BOOLEAN NOT NULL DEFAULT false,
    "conversions" JSONB NOT NULL DEFAULT '[]',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "isSample" BOOLEAN NOT NULL DEFAULT false,
    "partyId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Material_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMove" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "materialId" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "qtyM" BIGINT NOT NULL,
    "value" BIGINT NOT NULL DEFAULT 0,
    "lotId" UUID,
    "partyId" UUID,
    "owned" BOOLEAN NOT NULL DEFAULT true,
    "batch" TEXT,
    "expiry" TEXT,
    "reason" TEXT,
    "refId" UUID,
    "correctsId" UUID,
    "by" TEXT,
    "flags" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMove_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockRequest" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "materialId" UUID NOT NULL,
    "lotId" UUID,
    "qtyM" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'asked',
    "by" TEXT,
    "byName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BomVersion" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "size" TEXT,
    "version" INTEGER NOT NULL,
    "lines" JSONB NOT NULL,
    "wastePct" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BomVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubJob" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "partyId" UUID NOT NULL,
    "lotId" UUID NOT NULL,
    "stepId" UUID NOT NULL,
    "direction" TEXT NOT NULL DEFAULT 'out',
    "qtyM" BIGINT NOT NULL,
    "rateE4" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "dueDate" TEXT,
    "goodM" BIGINT NOT NULL DEFAULT 0,
    "rejectM" BIGINT NOT NULL DEFAULT 0,
    "lostM" BIGINT NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'sent',
    "materials" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubReturn" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "jobId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "goodM" BIGINT NOT NULL,
    "rejectM" BIGINT NOT NULL DEFAULT 0,
    "lostM" BIGINT NOT NULL DEFAULT 0,
    "by" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubReturn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Machine" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "unitId" UUID,
    "serviceEveryDays" INTEGER,
    "lastService" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Machine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MachineLog" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "machineId" UUID,
    "date" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL DEFAULT 0,
    "cost" BIGINT NOT NULL DEFAULT 0,
    "loss" BIGINT NOT NULL DEFAULT 0,
    "litresM" BIGINT NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MachineLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IssuedItem" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "item" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "date" TEXT NOT NULL,
    "returnedDate" TEXT,
    "condition" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IssuedItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assignment" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "lotId" UUID NOT NULL,
    "stepId" UUID NOT NULL,
    "workerId" UUID,
    "teamId" UUID,
    "machineId" UUID,
    "date" TEXT NOT NULL,
    "targetM" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualityNote" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "lotId" UUID,
    "stepId" UUID,
    "workerId" UUID,
    "reason" TEXT NOT NULL,
    "qtyM" BIGINT NOT NULL,
    "repairCost" BIGINT NOT NULL DEFAULT 0,
    "photoFile" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QualityNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'cash',
    "number" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "accountId" UUID,
    "partyId" UUID,
    "overhead" BOOLEAN NOT NULL DEFAULT true,
    "lotId" UUID,
    "note" TEXT,
    "reversedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Delivery" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "no" INTEGER NOT NULL,
    "partyId" UUID NOT NULL,
    "orderId" UUID,
    "date" TEXT NOT NULL,
    "lines" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'sent',
    "vehicle" TEXT,
    "note" TEXT,
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Delivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "no" INTEGER NOT NULL,
    "partyId" UUID NOT NULL,
    "orderId" UUID,
    "deliveryId" UUID,
    "date" TEXT NOT NULL,
    "dueDate" TEXT,
    "lines" JSONB NOT NULL,
    "subtotal" BIGINT NOT NULL,
    "discount" BIGINT NOT NULL DEFAULT 0,
    "vatBp" INTEGER NOT NULL DEFAULT 0,
    "vat" BIGINT NOT NULL DEFAULT 0,
    "total" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinishedMove" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "size" TEXT,
    "color" TEXT,
    "lotId" UUID,
    "date" TEXT NOT NULL,
    "qtyM" BIGINT NOT NULL,
    "value" BIGINT NOT NULL DEFAULT 0,
    "kind" TEXT NOT NULL,
    "refId" UUID,
    "by" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinishedMove_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cheque" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "direction" TEXT NOT NULL,
    "partyId" UUID NOT NULL,
    "no" TEXT NOT NULL,
    "bank" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "accountId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Cheque_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quotation" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "no" INTEGER NOT NULL,
    "partyName" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "cost" BIGINT NOT NULL,
    "price" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PeriodClose" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "closedBy" TEXT,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reopenedBy" TEXT,
    "reopenReason" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PeriodClose_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashCount" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "counted" BIGINT NOT NULL,
    "expected" BIGINT NOT NULL,
    "note" TEXT,
    "by" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashCount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memberId" UUID,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link" TEXT,
    "readAt" TIMESTAMP(3),
    "pushedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageLog" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "cost" BIGINT NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiDraft" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "output" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "by" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Counter" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Counter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ErasedPerson" (
    "id" UUID NOT NULL,
    "factoryId" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ErasedPerson_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Factory_ownerExternalId_key" ON "Factory"("ownerExternalId");

-- CreateIndex
CREATE UNIQUE INDEX "OwnerAccount_externalId_key" ON "OwnerAccount"("externalId");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_factoryId_key" ON "Subscription"("factoryId");

-- CreateIndex
CREATE INDEX "SubscriptionEvent_factoryId_idx" ON "SubscriptionEvent"("factoryId");

-- CreateIndex
CREATE INDEX "PriceRow_active_idx" ON "PriceRow"("active");

-- CreateIndex
CREATE UNIQUE INDEX "Coupon_code_key" ON "Coupon"("code");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformSetting_key_key" ON "PlatformSetting"("key");

-- CreateIndex
CREATE UNIQUE INDEX "FactoryTemplate_kind_key" ON "FactoryTemplate"("kind");

-- CreateIndex
CREATE INDEX "SupportAccess_factoryId_idx" ON "SupportAccess"("factoryId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_factoryId_idx" ON "Session"("factoryId");

-- CreateIndex
CREATE UNIQUE INDEX "Device_secretHash_key" ON "Device"("secretHash");

-- CreateIndex
CREATE INDEX "Device_factoryId_idx" ON "Device"("factoryId");

-- CreateIndex
CREATE UNIQUE INDEX "LoginTicket_codeHash_key" ON "LoginTicket"("codeHash");

-- CreateIndex
CREATE UNIQUE INDEX "PublicLink_tokenHash_key" ON "PublicLink"("tokenHash");

-- CreateIndex
CREATE INDEX "PublicLink_factoryId_idx" ON "PublicLink"("factoryId");

-- CreateIndex
CREATE UNIQUE INDEX "RateLimit_key_key" ON "RateLimit"("key");

-- CreateIndex
CREATE INDEX "Member_factoryId_idx" ON "Member"("factoryId");

-- CreateIndex
CREATE INDEX "Unit_factoryId_idx" ON "Unit"("factoryId");

-- CreateIndex
CREATE INDEX "Team_factoryId_idx" ON "Team"("factoryId");

-- CreateIndex
CREATE INDEX "Shift_factoryId_idx" ON "Shift"("factoryId");

-- CreateIndex
CREATE INDEX "Worker_factoryId_nidHash_idx" ON "Worker"("factoryId", "nidHash");

-- CreateIndex
CREATE INDEX "Worker_factoryId_mobileHash_idx" ON "Worker"("factoryId", "mobileHash");

-- CreateIndex
CREATE UNIQUE INDEX "Worker_factoryId_code_key" ON "Worker"("factoryId", "code");

-- CreateIndex
CREATE INDEX "WageStructure_factoryId_workerId_from_idx" ON "WageStructure"("factoryId", "workerId", "from");

-- CreateIndex
CREATE INDEX "WorkerDocument_factoryId_workerId_idx" ON "WorkerDocument"("factoryId", "workerId");

-- CreateIndex
CREATE INDEX "Attendance_factoryId_date_idx" ON "Attendance"("factoryId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_factoryId_workerId_date_key" ON "Attendance"("factoryId", "workerId", "date");

-- CreateIndex
CREATE INDEX "AttendanceEvent_factoryId_workerId_date_idx" ON "AttendanceEvent"("factoryId", "workerId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Holiday_factoryId_date_key" ON "Holiday"("factoryId", "date");

-- CreateIndex
CREATE INDEX "LeaveRequest_factoryId_workerId_idx" ON "LeaveRequest"("factoryId", "workerId");

-- CreateIndex
CREATE UNIQUE INDEX "LeaveOpening_factoryId_workerId_type_year_key" ON "LeaveOpening"("factoryId", "workerId", "type", "year");

-- CreateIndex
CREATE INDEX "Product_factoryId_idx" ON "Product"("factoryId");

-- CreateIndex
CREATE INDEX "Step_factoryId_idx" ON "Step"("factoryId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductStep_factoryId_productId_stepId_key" ON "ProductStep"("factoryId", "productId", "stepId");

-- CreateIndex
CREATE INDEX "RateCard_factoryId_productId_stepId_from_idx" ON "RateCard"("factoryId", "productId", "stepId", "from");

-- CreateIndex
CREATE INDEX "Lot_factoryId_status_idx" ON "Lot"("factoryId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Lot_factoryId_code_key" ON "Lot"("factoryId", "code");

-- CreateIndex
CREATE INDEX "Bundle_factoryId_lotId_idx" ON "Bundle"("factoryId", "lotId");

-- CreateIndex
CREATE UNIQUE INDEX "Bundle_factoryId_code_key" ON "Bundle"("factoryId", "code");

-- CreateIndex
CREATE INDEX "WorkEntry_factoryId_date_idx" ON "WorkEntry"("factoryId", "date");

-- CreateIndex
CREATE INDEX "WorkEntry_factoryId_workerId_date_idx" ON "WorkEntry"("factoryId", "workerId", "date");

-- CreateIndex
CREATE INDEX "WorkEntry_factoryId_lotId_stepId_idx" ON "WorkEntry"("factoryId", "lotId", "stepId");

-- CreateIndex
CREATE INDEX "WorkEntry_factoryId_status_idx" ON "WorkEntry"("factoryId", "status");

-- CreateIndex
CREATE INDEX "WorkEntry_factoryId_bundleId_stepId_idx" ON "WorkEntry"("factoryId", "bundleId", "stepId");

-- CreateIndex
CREATE INDEX "WorkEntry_factoryId_runId_idx" ON "WorkEntry"("factoryId", "runId");

-- CreateIndex
CREATE UNIQUE INDEX "SyncResult_factoryId_clientId_key" ON "SyncResult"("factoryId", "clientId");

-- CreateIndex
CREATE INDEX "IdleTime_factoryId_date_idx" ON "IdleTime"("factoryId", "date");

-- CreateIndex
CREATE INDEX "Loan_factoryId_workerId_idx" ON "Loan"("factoryId", "workerId");

-- CreateIndex
CREATE INDEX "LedgerEntry_factoryId_book_subjectId_idx" ON "LedgerEntry"("factoryId", "book", "subjectId");

-- CreateIndex
CREATE INDEX "LedgerEntry_factoryId_date_idx" ON "LedgerEntry"("factoryId", "date");

-- CreateIndex
CREATE INDEX "LedgerEntry_factoryId_refId_idx" ON "LedgerEntry"("factoryId", "refId");

-- CreateIndex
CREATE UNIQUE INDEX "Balance_factoryId_book_subjectId_key" ON "Balance"("factoryId", "book", "subjectId");

-- CreateIndex
CREATE INDEX "WageRun_factoryId_from_to_idx" ON "WageRun"("factoryId", "from", "to");

-- CreateIndex
CREATE INDEX "WageSlip_factoryId_workerId_idx" ON "WageSlip"("factoryId", "workerId");

-- CreateIndex
CREATE UNIQUE INDEX "WageSlip_factoryId_runId_workerId_key" ON "WageSlip"("factoryId", "runId", "workerId");

-- CreateIndex
CREATE INDEX "WageCut_factoryId_workerId_idx" ON "WageCut"("factoryId", "workerId");

-- CreateIndex
CREATE INDEX "WageCutUse_factoryId_cutId_idx" ON "WageCutUse"("factoryId", "cutId");

-- CreateIndex
CREATE INDEX "WagePayment_factoryId_runId_idx" ON "WagePayment"("factoryId", "runId");

-- CreateIndex
CREATE INDEX "WagePayment_factoryId_workerId_idx" ON "WagePayment"("factoryId", "workerId");

-- CreateIndex
CREATE INDEX "Dispute_factoryId_status_idx" ON "Dispute"("factoryId", "status");

-- CreateIndex
CREATE INDEX "Settlement_factoryId_idx" ON "Settlement"("factoryId");

-- CreateIndex
CREATE INDEX "ReviewItem_factoryId_status_idx" ON "ReviewItem"("factoryId", "status");

-- CreateIndex
CREATE INDEX "AuditLog_factoryId_at_idx" ON "AuditLog"("factoryId", "at");

-- CreateIndex
CREATE INDEX "AuditLog_factoryId_entity_entityId_idx" ON "AuditLog"("factoryId", "entity", "entityId");

-- CreateIndex
CREATE INDEX "PrivateView_factoryId_workerId_idx" ON "PrivateView"("factoryId", "workerId");

-- CreateIndex
CREATE INDEX "ImportBatch_factoryId_idx" ON "ImportBatch"("factoryId");

-- CreateIndex
CREATE UNIQUE INDEX "StoredFile_path_key" ON "StoredFile"("path");

-- CreateIndex
CREATE INDEX "StoredFile_factoryId_subjectId_idx" ON "StoredFile"("factoryId", "subjectId");

-- CreateIndex
CREATE INDEX "Party_factoryId_kind_idx" ON "Party"("factoryId", "kind");

-- CreateIndex
CREATE INDEX "Order_factoryId_status_idx" ON "Order"("factoryId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Order_factoryId_code_key" ON "Order"("factoryId", "code");

-- CreateIndex
CREATE INDEX "OrderLine_factoryId_orderId_idx" ON "OrderLine"("factoryId", "orderId");

-- CreateIndex
CREATE INDEX "Warehouse_factoryId_idx" ON "Warehouse"("factoryId");

-- CreateIndex
CREATE INDEX "Material_factoryId_idx" ON "Material"("factoryId");

-- CreateIndex
CREATE INDEX "StockMove_factoryId_materialId_idx" ON "StockMove"("factoryId", "materialId");

-- CreateIndex
CREATE INDEX "StockMove_factoryId_lotId_idx" ON "StockMove"("factoryId", "lotId");

-- CreateIndex
CREATE INDEX "StockRequest_factoryId_idx" ON "StockRequest"("factoryId");

-- CreateIndex
CREATE INDEX "BomVersion_factoryId_productId_idx" ON "BomVersion"("factoryId", "productId");

-- CreateIndex
CREATE INDEX "SubJob_factoryId_partyId_idx" ON "SubJob"("factoryId", "partyId");

-- CreateIndex
CREATE INDEX "SubReturn_factoryId_jobId_idx" ON "SubReturn"("factoryId", "jobId");

-- CreateIndex
CREATE INDEX "Machine_factoryId_idx" ON "Machine"("factoryId");

-- CreateIndex
CREATE INDEX "MachineLog_factoryId_date_idx" ON "MachineLog"("factoryId", "date");

-- CreateIndex
CREATE INDEX "IssuedItem_factoryId_workerId_idx" ON "IssuedItem"("factoryId", "workerId");

-- CreateIndex
CREATE INDEX "Assignment_factoryId_date_idx" ON "Assignment"("factoryId", "date");

-- CreateIndex
CREATE INDEX "QualityNote_factoryId_idx" ON "QualityNote"("factoryId");

-- CreateIndex
CREATE INDEX "Account_factoryId_idx" ON "Account"("factoryId");

-- CreateIndex
CREATE INDEX "Expense_factoryId_date_idx" ON "Expense"("factoryId", "date");

-- CreateIndex
CREATE INDEX "Delivery_factoryId_orderId_idx" ON "Delivery"("factoryId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_factoryId_no_key" ON "Delivery"("factoryId", "no");

-- CreateIndex
CREATE INDEX "Invoice_factoryId_partyId_idx" ON "Invoice"("factoryId", "partyId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_factoryId_no_key" ON "Invoice"("factoryId", "no");

-- CreateIndex
CREATE INDEX "FinishedMove_factoryId_productId_idx" ON "FinishedMove"("factoryId", "productId");

-- CreateIndex
CREATE INDEX "Cheque_factoryId_idx" ON "Cheque"("factoryId");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_factoryId_no_key" ON "Quotation"("factoryId", "no");

-- CreateIndex
CREATE INDEX "PeriodClose_factoryId_period_idx" ON "PeriodClose"("factoryId", "period");

-- CreateIndex
CREATE INDEX "CashCount_factoryId_idx" ON "CashCount"("factoryId");

-- CreateIndex
CREATE INDEX "Notification_factoryId_memberId_at_idx" ON "Notification"("factoryId", "memberId", "at");

-- CreateIndex
CREATE INDEX "MessageLog_factoryId_idx" ON "MessageLog"("factoryId");

-- CreateIndex
CREATE INDEX "AiDraft_factoryId_idx" ON "AiDraft"("factoryId");

-- CreateIndex
CREATE UNIQUE INDEX "Counter_factoryId_key_key" ON "Counter"("factoryId", "key");

-- CreateIndex
CREATE INDEX "ErasedPerson_factoryId_idx" ON "ErasedPerson"("factoryId");

