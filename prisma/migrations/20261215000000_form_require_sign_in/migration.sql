-- Private forms: respondents sign in, optionally limited to email domains
ALTER TABLE "forms" ADD COLUMN "requireSignIn" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "forms" ADD COLUMN "allowedEmailDomains" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- The signed-in respondent's email (never set on anonymous forms)
ALTER TABLE "form_responses" ADD COLUMN "respondentEmail" TEXT;

-- Who responded to a private form with "One response per person" on
CREATE TABLE "form_respondents" (
    "id" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "form_respondents_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "form_respondents_formId_userId_key" ON "form_respondents"("formId", "userId");
CREATE INDEX "form_respondents_userId_idx" ON "form_respondents"("userId");

ALTER TABLE "form_respondents" ADD CONSTRAINT "form_respondents_formId_fkey" FOREIGN KEY ("formId") REFERENCES "forms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "form_respondents" ADD CONSTRAINT "form_respondents_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
