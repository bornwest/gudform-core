-- One response per browser (checked with a cookie)
ALTER TABLE "forms" ADD COLUMN "oneResponsePerBrowser" BOOLEAN NOT NULL DEFAULT false;
