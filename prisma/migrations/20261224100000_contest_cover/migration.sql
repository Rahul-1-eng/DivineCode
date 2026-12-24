-- Additive, one optional compact raster cover per contest. Existing rows need no backfill.
CREATE TABLE IF NOT EXISTS "ContestCover" (
  "contestId" TEXT NOT NULL,
  "imageData" TEXT NOT NULL,
  "revision" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ContestCover_pkey" PRIMARY KEY ("contestId"),
  CONSTRAINT "ContestCover_contestId_fkey" FOREIGN KEY ("contestId") REFERENCES "Contest"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ContestCover_imageData_bound" CHECK (octet_length("imageData") BETWEEN 31 AND 174787),
  CONSTRAINT "ContestCover_imageData_raster" CHECK ("imageData" LIKE ('data:image/png'||chr(59)||'base64,%') OR "imageData" LIKE ('data:image/jpeg'||chr(59)||'base64,%')),
  CONSTRAINT "ContestCover_revision_bound" CHECK (char_length("revision") BETWEEN 1 AND 64)
);
