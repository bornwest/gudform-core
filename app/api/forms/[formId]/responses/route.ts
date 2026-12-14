import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/lib/db";
import { stripNulFromAnswers } from "@/lib/form-response";
import { claimGroupOptions, OptionTakenError } from "@/lib/group-choices";
import { COUNTABLE_RESPONSE_WHERE } from "@/lib/response-counts";
import { getRequestIp } from "@/lib/request-ip";
import {
  ALREADY_RESPONDED_MESSAGE,
  respondedCookieName,
  respondedCookieOptions,
} from "@/lib/responded-cookie";

// Public endpoint for submitting form responses
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ formId: string }> },
) {
  try {
    const body = await req.json();
    const answers = Array.isArray(body.answers)
      ? stripNulFromAnswers(body.answers)
      : body.answers;
    const { formId } = await params;

    const form = await prisma.form.findFirst({
      where: { id: formId, status: "PUBLISHED" },
      include: {
        user: { select: { email: true, name: true } },
        questions: {
          select: { id: true, type: true, title: true, properties: true },
        },
      },
    });

    if (!form) {
      return NextResponse.json({ error: "Form not found" }, { status: 404 });
    }

    // Check if form is closed
    if (form.closeDate && new Date() > form.closeDate) {
      return NextResponse.json({ error: "Form is closed" }, { status: 403 });
    }

    // Private forms take responses only through the form page, which
    // checks the respondent's sign-in.
    if (form.requireSignIn) {
      return NextResponse.json(
        { error: "This form requires sign-in. Fill it in on its own page." },
        { status: 403 },
      );
    }

    // One response per browser
    const cookieName = respondedCookieName(formId);
    if (form.oneResponsePerBrowser && req.cookies.has(cookieName)) {
      return NextResponse.json(
        { error: ALREADY_RESPONDED_MESSAGE },
        { status: 409 },
      );
    }

    // Check response limit
    if (form.responseLimit) {
      const count = await prisma.formResponse.count({
        where: { formId, ...COUNTABLE_RESPONSE_WHERE },
      });
      if (count >= form.responseLimit) {
        return NextResponse.json(
          { error: "Response limit reached" },
          { status: 403 },
        );
      }
    }

    const response = await prisma.$transaction(async (tx) => {
      const created = await tx.formResponse.create({
        data: {
          formId,
          completedAt: new Date(),
          // Anonymous forms store nothing about the request.
          ipAddress:
            form.collectIpAddress && !form.anonymous
              ? (getRequestIp(req.headers) ?? null)
              : null,
          userAgent: form.anonymous
            ? null
            : req.headers.get("user-agent") || null,
          referrer: form.anonymous ? null : req.headers.get("referer") || null,
          answers: {
            create: answers.map(
              (a: { questionId: string; value: string }) => ({
                questionId: a.questionId,
                value: a.value,
              }),
            ),
          },
        },
      });
      // Group dropdowns where each name can be picked once.
      await claimGroupOptions(
        tx,
        { id: formId, userId: form.userId },
        form.questions,
        answers,
        created.id,
      );
      return created;
    });

    // Fire-and-forget post-submission actions (notifications, webhooks, integrations)
    const { triggerPostSubmissionActions } = await import(
      "@/lib/post-submission"
    );
    triggerPostSubmissionActions(form, answers, response.id).catch(() => {});

    const res = NextResponse.json({ id: response.id });
    if (form.oneResponsePerBrowser) {
      res.cookies.set(cookieName, "1", respondedCookieOptions());
    }
    return res;
  } catch (error) {
    if (error instanceof OptionTakenError) {
      return NextResponse.json(
        { error: error.message, questionId: error.questionId },
        { status: 409 },
      );
    }
    console.error("Error submitting response:", error);
    return NextResponse.json(
      { error: "Failed to submit response" },
      { status: 500 },
    );
  }
}
