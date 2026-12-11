import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/lib/db";
import {
  respondedCookieName,
  respondedCookieOptions,
} from "@/lib/responded-cookie";

// Marks this browser as having responded to a "One response per browser"
// form. The form calls this right after a successful submission. It's a
// route handler rather than part of the submit server action because a
// server action that sets a cookie makes Next.js re-render the page, which
// would swap the thank-you screen for "already responded".
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ formId: string }> },
) {
  const { formId } = await params;
  const body = await req.json().catch(() => ({}));
  const responseId = typeof body.responseId === "string" ? body.responseId : "";

  const form = await prisma.form.findUnique({
    where: { id: formId },
    select: { oneResponsePerBrowser: true },
  });
  if (!form?.oneResponsePerBrowser || !responseId) {
    return NextResponse.json({ marked: false });
  }

  // Only after a real response to this form.
  const response = await prisma.formResponse.findFirst({
    where: { id: responseId, formId },
    select: { id: true },
  });
  if (!response) return NextResponse.json({ marked: false });

  const res = NextResponse.json({ marked: true });
  res.cookies.set(respondedCookieName(formId), "1", respondedCookieOptions());
  return res;
}
