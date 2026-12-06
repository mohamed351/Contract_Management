-- CreateTable
CREATE TABLE "Currency" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "symbol" TEXT,
    "decimalPlaces" INTEGER NOT NULL DEFAULT 2,
    "exchangeRate" DECIMAL NOT NULL DEFAULT 1,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Currency_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyId" TEXT,
    "expires" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "method" TEXT NOT NULL DEFAULT 'password',
    "userAgent" TEXT,
    CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Session" ("expires", "id", "sessionToken", "userId") SELECT "expires", "id", "sessionToken", "userId" FROM "Session";
DROP TABLE "Session";
ALTER TABLE "new_Session" RENAME TO "Session";
CREATE UNIQUE INDEX "Session_sessionToken_key" ON "Session"("sessionToken");
CREATE INDEX "Session_userId_idx" ON "Session"("userId");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "username" TEXT,
    "passwordHash" TEXT,
    "failedLogins" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" DATETIME,
    "lastLoginAt" DATETIME,
    "name" TEXT,
    "image" TEXT,
    "emailVerified" DATETIME,
    "isPlatformAdmin" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_User" ("createdAt", "email", "emailVerified", "id", "image", "isPlatformAdmin", "name", "updatedAt") SELECT "createdAt", "email", "emailVerified", "id", "image", "isPlatformAdmin", "name", "updatedAt" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Currency_companyId_isActive_idx" ON "Currency"("companyId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Currency_companyId_code_key" ON "Currency"("companyId", "code");


-- ── Data: starter currencies for every existing company ──
INSERT INTO "Currency" ("id", "companyId", "code", "name", "symbol", "decimalPlaces", "exchangeRate", "isDefault", "isActive", "updatedAt")
SELECT lower(hex(randomblob(12))), c."id", x.code, x.name, x.symbol, x.dp, 1, 0, 1, CURRENT_TIMESTAMP
FROM "Company" c
CROSS JOIN (
  SELECT 'USD' AS code, 'US Dollar' AS name, '$' AS symbol, 2 AS dp
  UNION ALL SELECT 'EUR', 'Euro', '€', 2
  UNION ALL SELECT 'GBP', 'Pound Sterling', '£', 2
  UNION ALL SELECT 'EGP', 'Egyptian Pound', 'E£', 2
  UNION ALL SELECT 'SAR', 'Saudi Riyal', 'SAR', 2
  UNION ALL SELECT 'AED', 'UAE Dirham', 'AED', 2
) x;

-- The company's default currency, if it is not in the list above.
INSERT INTO "Currency" ("id", "companyId", "code", "name", "isActive", "updatedAt")
SELECT lower(hex(randomblob(12))), c."id", upper(c."defaultCurrency"), upper(c."defaultCurrency"), 1, CURRENT_TIMESTAMP
FROM "Company" c
WHERE NOT EXISTS (SELECT 1 FROM "Currency" k WHERE k."companyId" = c."id" AND k."code" = upper(c."defaultCurrency"));

-- Codes already used on contracts / cost requests stay valid.
INSERT INTO "Currency" ("id", "companyId", "code", "name", "isActive", "updatedAt")
SELECT lower(hex(randomblob(12))), u."companyId", u."code", u."code", 1, CURRENT_TIMESTAMP
FROM (
  SELECT DISTINCT "companyId", upper("currency") AS code FROM "Contract"
  UNION SELECT DISTINCT "companyId", upper("currency") FROM "CostRequest"
) u
WHERE NOT EXISTS (SELECT 1 FROM "Currency" k WHERE k."companyId" = u."companyId" AND k."code" = u."code");
UPDATE "Contract" SET "currency" = upper("currency");
UPDATE "CostRequest" SET "currency" = upper("currency");

UPDATE "Currency" SET "isDefault" = 1
WHERE EXISTS (SELECT 1 FROM "Company" c WHERE c."id" = "Currency"."companyId" AND upper(c."defaultCurrency") = "Currency"."code");

-- New permission (the "owner" system role implies every permission).
INSERT INTO "Permission" ("id", "key", "description")
SELECT lower(hex(randomblob(12))), 'currencies.manage', 'Manage currencies and exchange rates'
WHERE NOT EXISTS (SELECT 1 FROM "Permission" WHERE "key" = 'currencies.manage');
