-- Groups shared with teams
CREATE TABLE "group_teams" (
    "id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_teams_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "group_teams_group_id_team_id_key" ON "group_teams"("group_id", "team_id");
CREATE INDEX "group_teams_group_id_idx" ON "group_teams"("group_id");
CREATE INDEX "group_teams_team_id_idx" ON "group_teams"("team_id");

ALTER TABLE "group_teams" ADD CONSTRAINT "group_teams_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_teams" ADD CONSTRAINT "group_teams_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
