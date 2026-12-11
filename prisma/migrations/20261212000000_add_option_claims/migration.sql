-- CreateTable
CREATE TABLE "option_claims" (
    "id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "response_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "option_claims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "option_claims_response_id_idx" ON "option_claims"("response_id");

-- CreateIndex
CREATE INDEX "option_claims_member_id_idx" ON "option_claims"("member_id");

-- CreateIndex
CREATE UNIQUE INDEX "option_claims_question_id_member_id_key" ON "option_claims"("question_id", "member_id");

-- AddForeignKey
ALTER TABLE "option_claims" ADD CONSTRAINT "option_claims_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "option_claims" ADD CONSTRAINT "option_claims_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "group_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "option_claims" ADD CONSTRAINT "option_claims_response_id_fkey" FOREIGN KEY ("response_id") REFERENCES "form_responses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
