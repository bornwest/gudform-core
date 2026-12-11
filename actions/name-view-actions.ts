"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { editableFormsWhere } from "@/lib/form-access";
import { isFormOwner } from "@/lib/form-ownership";
import { createCompletedFormResponse } from "@/lib/form-response";
import {
  formGroupsWhere,
  getGroupSource,
  OptionTakenError,
} from "@/lib/group-choices";

// The "By name" view on a form's Responses page: for each one-per-name
// group question, every name in the group with the response that picked it,
// or "pending" if nobody has. Anyone who can see the responses can see this.
// Form admins (the creator, or an OWNER/ADMIN of a team the form or its
// collection is shared with) can also fill in pending names, which saves a
// response for each.

/** Question types an admin can fill in from a text box. */
const FILLABLE_TYPES = new Set([
  "SHORT_TEXT",
  "LONG_TEXT",
  "EMAIL",
  "NUMBER",
  "PHONE",
]);

/** Screens and statements, which take no answer. */
const NON_ANSWER_TYPES = new Set([
  "WELCOME_SCREEN",
  "THANK_YOU_SCREEN",
  "STATEMENT",
]);

type ViewAnswer = { questionId: string; title: string; value: string };
type ViewResponse = {
  id: string;
  submittedAt: Date;
  answers: ViewAnswer[];
};

async function requireUserId(): Promise<string> {
  const user = await getCurrentUser();
  if (!user?.id) throw new Error("Unauthorized");
  return user.id;
}

async function loadForm(formId: string, userId: string) {
  return prisma.form.findFirst({
    where: { id: formId, ...editableFormsWhere(userId) },
    select: {
      id: true,
      userId: true,
      questions: {
        where: { deletedAt: null },
        orderBy: { order: "asc" },
        select: {
          id: true,
          type: true,
          title: true,
          required: true,
          properties: true,
        },
      },
    },
  });
}

/**
 * Data for the "By name" view. Returns null when the form has no
 * one-per-name group question (the view isn't offered then).
 */
export async function getNameView(formId: string) {
  const userId = await requireUserId();
  const form = await loadForm(formId, userId);
  if (!form) throw new Error("Form not found");

  const nameQuestions = form.questions.flatMap((q) => {
    const source = getGroupSource(q);
    return source?.unique ? [{ ...q, groupId: source.groupId }] : [];
  });
  if (nameQuestions.length === 0) return null;

  const titles = new Map(form.questions.map((q) => [q.id, q.title]));
  const groups = await prisma.group.findMany({
    where: {
      id: { in: nameQuestions.map((q) => q.groupId) },
      ...formGroupsWhere(form),
    },
    select: {
      id: true,
      name: true,
      members: {
        select: { id: true, label: true },
        orderBy: { position: "asc" },
      },
    },
  });
  const groupById = new Map(groups.map((g) => [g.id, g]));

  const responseInclude = {
    answers: { select: { questionId: true, value: true } },
  } as const;
  const toViewResponse = (r: {
    id: string;
    startedAt: Date;
    completedAt: Date | null;
    answers: { questionId: string; value: string }[];
  }, nameQuestionId: string): ViewResponse => ({
    id: r.id,
    submittedAt: r.completedAt ?? r.startedAt,
    answers: r.answers
      .filter((a) => a.questionId !== nameQuestionId && titles.has(a.questionId))
      .sort(
        (a, b) =>
          form.questions.findIndex((q) => q.id === a.questionId) -
          form.questions.findIndex((q) => q.id === b.questionId),
      )
      .map((a) => ({
        questionId: a.questionId,
        title: titles.get(a.questionId) ?? "",
        value: a.value,
      })),
  });

  const views = await Promise.all(
    nameQuestions.map(async (q) => {
      const group = groupById.get(q.groupId);
      const [claims, orphans] = await Promise.all([
        prisma.optionClaim.findMany({
          where: { questionId: q.id },
          select: {
            memberId: true,
            response: { include: responseInclude },
          },
        }),
        // Responses that named someone but hold no claim on this question:
        // the name was removed from the group, or the response came in
        // before "one pick per name" was turned on.
        prisma.formResponse.findMany({
          where: {
            formId,
            completedAt: { not: null },
            answers: { some: { questionId: q.id, value: { not: "" } } },
            optionClaims: { none: { questionId: q.id } },
          },
          include: responseInclude,
          orderBy: { completedAt: "asc" },
        }),
      ]);
      const claimByMember = new Map(
        claims.map((c) => [c.memberId, c.response]),
      );

      const rows = (group?.members ?? []).map((m) => {
        const response = claimByMember.get(m.id);
        return {
          memberId: m.id,
          label: m.label,
          response: response ? toViewResponse(response, q.id) : null,
        };
      });

      return {
        questionId: q.id,
        title: q.title,
        groupName: group?.name ?? null,
        rows,
        otherResponses: orphans.map((r) => ({
          label: r.answers.find((a) => a.questionId === q.id)?.value ?? "",
          response: toViewResponse(r, q.id),
        })),
      };
    }),
  );

  // What an admin fills in for a pending name: every other question that
  // takes an answer. Required ones this page can't fill block filling in.
  const otherQuestions = form.questions.filter(
    (q) =>
      !NON_ANSWER_TYPES.has(q.type) &&
      !nameQuestions.some((n) => n.id === q.id),
  );
  const fillQuestions = otherQuestions
    .filter((q) => FILLABLE_TYPES.has(q.type))
    .map((q) => ({
      id: q.id,
      title: q.title,
      type: q.type,
      required: q.required,
    }));
  const blocking = otherQuestions.filter(
    (q) => q.required && !FILLABLE_TYPES.has(q.type),
  );

  return {
    views,
    canFill: await isFormOwner(form, userId),
    fillQuestions,
    fillBlockedBy: blocking.map((q) => q.title),
    // A form with several one-per-name questions needs every one of them
    // answered, so filling in one name at a time only works with one.
    multipleNameQuestions: nameQuestions.length > 1,
  };
}

/**
 * Saves a response for each pending name the admin filled in. Each entry is
 * saved on its own, so one name someone else just took doesn't stop the
 * rest. Entries with every answer blank are skipped.
 */
export async function fillPendingNames(
  formId: string,
  questionId: string,
  entries: { memberId: string; answers: Record<string, string> }[],
): Promise<
  | {
      saved: string[];
      failed: { memberId: string; error: string }[];
    }
  | { error: string }
> {
  const userId = await requireUserId();
  const form = await loadForm(formId, userId);
  if (!form || !(await isFormOwner(form, userId))) {
    return { error: "Only this form's admins can fill in names." };
  }

  const nameQuestion = form.questions.find((q) => q.id === questionId);
  const source = nameQuestion ? getGroupSource(nameQuestion) : null;
  if (!source?.unique) return { error: "This question isn't one per name." };

  const fillable = new Set(
    form.questions
      .filter((q) => q.id !== questionId && FILLABLE_TYPES.has(q.type))
      .map((q) => q.id),
  );
  const members = await prisma.groupMember.findMany({
    where: {
      id: { in: entries.map((e) => e.memberId) },
      groupId: source.groupId,
      group: formGroupsWhere(form),
    },
    select: { id: true, label: true },
  });
  const labelById = new Map(members.map((m) => [m.id, m.label]));

  const saved: string[] = [];
  const failed: { memberId: string; error: string }[] = [];

  // One at a time, so a failure only affects its own name.
  for (const entry of entries) {
    const label = labelById.get(entry.memberId);
    if (!label) {
      failed.push({
        memberId: entry.memberId,
        error: "This name is no longer in the group.",
      });
      continue;
    }
    const answers = Object.entries(entry.answers)
      .filter(([id, value]) => fillable.has(id) && value.trim())
      .map(([id, value]) => ({ questionId: id, value: value.trim() }));
    if (answers.length === 0) continue;

    try {
      await createCompletedFormResponse(
        formId,
        [{ questionId, value: label }, ...answers],
        undefined,
        { skipResponseLimit: true },
      );
      saved.push(entry.memberId);
    } catch (error) {
      failed.push({
        memberId: entry.memberId,
        error:
          error instanceof OptionTakenError
            ? "Someone else just picked this name."
            : error instanceof Error
              ? error.message
              : "Couldn't save this one.",
      });
    }
  }

  if (saved.length > 0) {
    revalidatePath(`/dashboard/forms/${formId}/responses`);
  }
  return { saved, failed };
}
