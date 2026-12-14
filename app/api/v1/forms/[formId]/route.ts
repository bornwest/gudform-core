import { NextResponse } from "next/server";

import { prisma } from "@/lib/db";
import { ownedFormsWhere, usableCollectionsWhere } from "@/lib/form-access";
import { authorizeApiRequest } from "@/lib/api-auth";
import { COUNTABLE_RESPONSE_WHERE } from "@/lib/response-counts";
import { normalizeEmailDomains } from "@/lib/form-respondents";

interface RouteContext {
  params: Promise<{ formId: string }>;
}

export async function GET(req: Request, context: RouteContext) {
  const gate = await authorizeApiRequest(req);
  if (!gate.ok) return gate.response;
  const auth = gate.auth;

  const { formId } = await context.params;

  const form = await prisma.form.findFirst({
    where: { id: formId, ...ownedFormsWhere(auth.userId) },
    include: {
      questions: { orderBy: { order: "asc" } },
      collection: { select: { id: true, name: true } },
      _count: { select: { responses: { where: COUNTABLE_RESPONSE_WHERE } } },
    },
  });

  if (!form) {
    return NextResponse.json({ error: "Form not found" }, { status: 404 });
  }

  return NextResponse.json({ form });
}

export async function PATCH(req: Request, context: RouteContext) {
  const gate = await authorizeApiRequest(req);
  if (!gate.ok) return gate.response;
  const auth = gate.auth;

  const { formId } = await context.params;
  const body = await req.json().catch(() => ({}));

  const form = await prisma.form.findFirst({
    where: { id: formId, ...ownedFormsWhere(auth.userId) },
  });

  if (!form) {
    return NextResponse.json({ error: "Form not found" }, { status: 404 });
  }

  const allowedFields = [
    "title",
    "description",
    "themeColor",
    "backgroundColor",
    "showProgressBar",
    "redirectUrl",
    "notifyOnResponse",
    "collectIpAddress",
    "anonymous",
    "oneResponsePerBrowser",
    "requireSignIn",
    "allowedEmailDomains",
    "status",
    "collectionId",
  ];

  const updateData: Record<string, any> = {};
  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      updateData[field] = body[field];
    }
  }

  // An anonymous form never collects IP addresses.
  if (
    updateData.anonymous === true ||
    (form.anonymous && updateData.anonymous !== false)
  ) {
    updateData.collectIpAddress = false;
  }

  if (updateData.allowedEmailDomains !== undefined) {
    const domains = updateData.allowedEmailDomains;
    if (
      !Array.isArray(domains) ||
      domains.some((domain: unknown) => typeof domain !== "string")
    ) {
      return NextResponse.json(
        { error: "allowedEmailDomains must be an array of domains" },
        { status: 400 },
      );
    }
    try {
      updateData.allowedEmailDomains = normalizeEmailDomains(domains);
    } catch (error) {
      return NextResponse.json(
        { error: (error as Error).message },
        { status: 400 },
      );
    }
  }

  if (updateData.collectionId) {
    const collection = await prisma.collection.findFirst({
      where: { id: updateData.collectionId, ...usableCollectionsWhere(auth.userId) },
    });
    if (!collection) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 },
      );
    }
  }

  if (updateData.status === "PUBLISHED" && form.status !== "PUBLISHED") {
    updateData.publishedAt = new Date();
  }

  const updated = await prisma.form.update({
    where: { id: formId },
    data: updateData,
  });

  return NextResponse.json({ form: updated });
}

export async function DELETE(req: Request, context: RouteContext) {
  const gate = await authorizeApiRequest(req);
  if (!gate.ok) return gate.response;
  const auth = gate.auth;

  const { formId } = await context.params;

  // Deleting stays with the primary owner; team admins cannot delete.
  const form = await prisma.form.findFirst({
    where: { id: formId, userId: auth.userId },
  });

  if (!form) {
    return NextResponse.json({ error: "Form not found" }, { status: 404 });
  }

  await prisma.form.delete({ where: { id: formId } });

  return NextResponse.json({ deleted: true });
}
