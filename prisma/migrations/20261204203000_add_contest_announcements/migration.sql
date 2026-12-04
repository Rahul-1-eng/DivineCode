CREATE TABLE "ContestAnnouncement" (
    "id" TEXT NOT NULL,
    "contestId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContestAnnouncement_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ContestAnnouncement_contestId_createdAt_idx"
ON "ContestAnnouncement"("contestId", "createdAt");

ALTER TABLE "ContestAnnouncement"
ADD CONSTRAINT "ContestAnnouncement_contestId_fkey"
FOREIGN KEY ("contestId") REFERENCES "Contest"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ContestAnnouncement"
ADD CONSTRAINT "ContestAnnouncement_authorId_fkey"
FOREIGN KEY ("authorId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
