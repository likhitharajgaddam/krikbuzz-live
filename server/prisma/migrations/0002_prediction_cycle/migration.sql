ALTER TABLE "Prediction" ADD COLUMN "cycle" INTEGER NOT NULL DEFAULT 1;

DROP INDEX "Prediction_matchId_innings_over_idx";
DROP INDEX "Prediction_userId_matchId_innings_over_key";

CREATE INDEX "Prediction_matchId_cycle_innings_over_idx"
ON "Prediction"("matchId", "cycle", "innings", "over");

CREATE UNIQUE INDEX "Prediction_userId_matchId_cycle_innings_over_key"
ON "Prediction"("userId", "matchId", "cycle", "innings", "over");
