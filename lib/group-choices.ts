import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db";

// Dropdown questions can take their options from a group instead of a typed
// list: `properties.groupId` names the group, and `properties.uniqueOptions`
// means each name can be picked by only one response. The names are never
// copied into the form; they're looked up whenever the form is shown or a
// response is saved, so editing the group changes the form straight away.
//
// A form can use a group its creator owns, one shared with a team the form
// is shared with (directly or through its collection), or one shared with a
// team its creator is on. A groupId pointing at any other group is ignored,
// so a form can't expose a list its team hasn't been given.

/** The form a question belongs to: its id and its creator. */
export type FormRef = { id: string; userId: string };

/** Teams a form is shared with: its legacy team, or its collection's teams. */
function teamsOfFormWhere(formId: string): Prisma.TeamWhereInput {
  return {
    OR: [
      { forms: { some: { id: formId } } },
      {
        collectionTeams: {
          some: { collection: { forms: { some: { id: formId } } } },
        },
      },
    ],
  };
}

/** Groups the form's dropdowns may take names from. */
export function formGroupsWhere(form: FormRef): Prisma.GroupWhereInput {
  return {
    OR: [
      { userId: form.userId },
      { teams: { some: { team: teamsOfFormWhere(form.id) } } },
      // A new form isn't shared with any team yet, so this is what lets its
      // creator use a group someone shared with their team.
      {
        teams: {
          some: { team: { members: { some: { userId: form.userId } } } },
        },
      },
    ],
  };
}

/** Forms shared with any of these teams, directly or through a collection. */
export function formsOnTeamsWhere(teamIds: string[]): Prisma.FormWhereInput {
  return {
    OR: [
      { teamId: { in: teamIds } },
      { collection: { teams: { some: { teamId: { in: teamIds } } } } },
    ],
  };
}

/**
 * Forms that can use a group shared with any of these teams: forms shared
 * with one of them, and forms whose creator is on one of them.
 */
export function formsReachingTeamGroupsWhere(
  teamIds: string[],
): Prisma.FormWhereInput {
  return {
    OR: [
      formsOnTeamsWhere(teamIds),
      { user: { teamMembers: { some: { teamId: { in: teamIds } } } } },
    ],
  };
}

/** Other users' groups shared with a team the user belongs to. */
export function sharedGroupsWhere(userId: string): Prisma.GroupWhereInput {
  return {
    userId: { not: userId },
    teams: { some: { team: { members: { some: { userId } } } } },
  };
}

/**
 * Groups the user can edit: their own, and ones shared with edit access to
 * a team they belong to (any role).
 */
export function editableGroupsWhere(userId: string): Prisma.GroupWhereInput {
  return {
    OR: [
      { userId },
      {
        teams: {
          some: { canEdit: true, team: { members: { some: { userId } } } },
        },
      },
    ],
  };
}

type QuestionLike = {
  id: string;
  type: string;
  required?: boolean;
  properties: unknown;
};

type GroupSource = { groupId: string; unique: boolean };

/** The group a question takes its options from, if any. */
export function getGroupSource(question: {
  type: string;
  properties: unknown;
}): GroupSource | null {
  if (question.type !== "DROPDOWN") return null;
  const props = (question.properties ?? {}) as Record<string, unknown>;
  if (typeof props.groupId !== "string" || !props.groupId) return null;
  return { groupId: props.groupId, unique: props.uniqueOptions === true };
}

/** Thrown when a name was taken by another response first. */
export class OptionTakenError extends Error {
  constructor(
    readonly questionId: string,
    readonly label: string,
  ) {
    super(
      `Sorry, "${label}" was just picked by someone else. Please choose another name.`,
    );
    this.name = "OptionTakenError";
  }
}

type Db = Prisma.TransactionClient | typeof prisma;

async function loadGroupMembers(
  db: Db,
  form: FormRef,
  groupIds: string[],
): Promise<Map<string, { id: string; label: string }[]>> {
  const members = await db.groupMember.findMany({
    where: { groupId: { in: groupIds }, group: formGroupsWhere(form) },
    select: { id: true, label: true, groupId: true },
    orderBy: { position: "asc" },
  });
  const byGroup = new Map<string, { id: string; label: string }[]>();
  for (const m of members) {
    const list = byGroup.get(m.groupId) ?? [];
    list.push({ id: m.id, label: m.label });
    byGroup.set(m.groupId, list);
  }
  return byGroup;
}

/**
 * Returns the questions with each group dropdown's `choices` filled in from
 * its group. With `hideTaken`, names already picked on one-per-name
 * questions are left out (for showing the form); without it, every name is
 * kept (for validating a submission before the claim is made).
 */
export async function withGroupChoices<Q extends QuestionLike>(
  form: FormRef,
  questions: Q[],
  { hideTaken }: { hideTaken: boolean },
): Promise<Q[]> {
  const sources = new Map<string, GroupSource>();
  for (const q of questions) {
    const source = getGroupSource(q);
    if (source) sources.set(q.id, source);
  }
  if (sources.size === 0) return questions;

  const groupIds = Array.from(
    new Set(Array.from(sources.values()).map((s) => s.groupId)),
  );
  const membersByGroup = await loadGroupMembers(prisma, form, groupIds);

  const takenByQuestion = new Map<string, Set<string>>();
  if (hideTaken) {
    const uniqueIds = Array.from(sources.entries())
      .filter(([, s]) => s.unique)
      .map(([id]) => id);
    if (uniqueIds.length > 0) {
      const claims = await prisma.optionClaim.findMany({
        where: { questionId: { in: uniqueIds } },
        select: { questionId: true, memberId: true },
      });
      for (const c of claims) {
        const set = takenByQuestion.get(c.questionId) ?? new Set<string>();
        set.add(c.memberId);
        takenByQuestion.set(c.questionId, set);
      }
    }
  }

  return questions.map((q) => {
    const source = sources.get(q.id);
    if (!source) return q;
    const taken = takenByQuestion.get(q.id);
    const choices = (membersByGroup.get(source.groupId) ?? [])
      .filter((m) => !taken?.has(m.id))
      .map((m) => m.label);
    const props = { ...((q.properties ?? {}) as Record<string, unknown>) };
    // The renderer reads the legacy `options` key before `choices`.
    delete props.options;
    return {
      ...q,
      properties: { ...props, choices, allowOther: false },
    };
  });
}

/**
 * Records the names a response picked on one-per-name questions. Call inside
 * the transaction that saves the response: if another response already has
 * a name, this throws OptionTakenError and the whole save rolls back.
 */
export async function claimGroupOptions(
  tx: Prisma.TransactionClient,
  form: FormRef,
  questions: QuestionLike[],
  answers: { questionId: string; value: string }[],
  responseId: string,
): Promise<void> {
  const unique = questions
    .map((q) => ({ q, source: getGroupSource(q) }))
    .filter(
      (x): x is { q: QuestionLike; source: GroupSource } =>
        x.source?.unique === true,
    );
  if (unique.length === 0) return;

  const answerMap = new Map(answers.map((a) => [a.questionId, a.value.trim()]));
  const toClaim = unique.filter(({ q }) => answerMap.get(q.id));
  if (toClaim.length === 0) return;

  const membersByGroup = await loadGroupMembers(
    tx,
    form,
    Array.from(new Set(toClaim.map((x) => x.source.groupId))),
  );

  for (const { q, source } of toClaim) {
    const label = answerMap.get(q.id)!;
    const member = membersByGroup
      .get(source.groupId)
      ?.find((m) => m.label === label);
    if (!member) {
      throw new Error("Answer must be one of the available choices");
    }
    try {
      await tx.optionClaim.create({
        data: { questionId: q.id, memberId: member.id, responseId },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new OptionTakenError(q.id, label);
      }
      throw error;
    }
  }
}

/**
 * True when a required one-per-name question on the form has no names left,
 * so nobody else can submit it. The form is then treated as closed.
 */
export async function hasNoNamesLeft(form: FormRef): Promise<boolean> {
  const questions = await prisma.question.findMany({
    where: {
      formId: form.id,
      deletedAt: null,
      type: "DROPDOWN",
      required: true,
    },
    select: { id: true, type: true, properties: true },
  });
  for (const q of questions) {
    const source = getGroupSource(q);
    if (!source?.unique) continue;
    const [members, claimed] = await Promise.all([
      prisma.groupMember.count({
        where: { groupId: source.groupId, group: formGroupsWhere(form) },
      }),
      prisma.optionClaim.count({ where: { questionId: q.id } }),
    ]);
    if (claimed >= members) return true;
  }
  return false;
}
