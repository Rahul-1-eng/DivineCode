ALTER TABLE "Contest"
ADD COLUMN "scoreboardFreezeOverride" BOOLEAN,
ADD COLUMN "scoreboardFrozenAt" TIMESTAMP(3);
