-- Support contest scheduler and pending-judgment queries.
CREATE INDEX "Contest_status_endTime_idx" ON "Contest"("status", "endTime");
CREATE INDEX "Submission_contestId_status_idx" ON "Submission"("contestId", "status");
