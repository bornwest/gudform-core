-- Responses entered by a form admin for names nobody picked
ALTER TABLE "form_responses" ADD COLUMN "added_by_admin" BOOLEAN NOT NULL DEFAULT false;
