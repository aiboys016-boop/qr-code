-- DineMitra: Instagram button, stamp card and private guest feedback
ALTER TABLE "ShopSettings" ADD COLUMN "instagramHandle" TEXT;
ALTER TABLE "ShopSettings" ADD COLUMN "stampsEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ShopSettings" ADD COLUMN "stampsNeeded" INTEGER NOT NULL DEFAULT 6;
ALTER TABLE "ShopSettings" ADD COLUMN "stampReward" TEXT;

CREATE TABLE "GuestFeedback" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "rating" INTEGER NOT NULL,
    "message" TEXT,
    "table" TEXT,
    "orderCode" TEXT,
    "name" TEXT,
    "phone" TEXT,
    "seen" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "GuestFeedback_createdAt_idx" ON "GuestFeedback"("createdAt");

CREATE TABLE "StampRedemption" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "phone" TEXT NOT NULL,
    "reward" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "StampRedemption_phone_idx" ON "StampRedemption"("phone");
