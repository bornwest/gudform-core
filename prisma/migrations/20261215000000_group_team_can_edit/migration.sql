-- Teams a group is shared with can be given edit access
ALTER TABLE "group_teams" ADD COLUMN "can_edit" BOOLEAN NOT NULL DEFAULT false;
