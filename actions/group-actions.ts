"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { COLLECTION_MANAGER_ROLES, editableFormsWhere } from "@/lib/form-access";
import {
  editableGroupsWhere,
  formGroupsWhere,
  formsReachingTeamGroupsWhere,
  sharedGroupsWhere,
} from "@/lib/group-choices";
import { validateGroupName, validateMemberLabels } from "@/lib/groups";

// A group belongs to the user who made it. They can share it with teams
// they own or admin, like a collection; team members can then see it and use
// it on their forms. A team can be given edit access, and then any of its
// members can change the group's names, rename it and share it with teams
// they own or admin. Only the owner can delete it. Validation problems come
// back as { error } because server action errors are masked in production.

async function requireUserId(): Promise<string> {
  const user = await getCurrentUser();
  if (!user?.id) throw new Error("Unauthorized");
  return user.id;
}

const memberSelect = { id: true, label: true, position: true } as const;

function displayName(user: { name: string | null; email: string | null }) {
  return user.name || user.email || "Another user";
}

/** Whether the user is an owner or admin of the team. */
async function managesTeam(userId: string, teamId: string): Promise<boolean> {
  const membership = await prisma.teamMember.findFirst({
    where: { teamId, userId, role: { in: [...COLLECTION_MANAGER_ROLES] } },
    select: { id: true },
  });
  return membership !== null;
}

/** Only the teams the viewer is on; other assignments aren't theirs to see. */
function viewerTeamsSelect(userId: string) {
  return {
    where: { team: { members: { some: { userId } } } },
    select: { canEdit: true, team: { select: { name: true } } },
  } as const;
}

/**
 * Titles of forms with a live question taking its options from the group,
 * among forms matching `formWhere`. Up to three, for an error message.
 */
async function formsUsingGroup(
  groupId: string,
  formWhere: Prisma.FormWhereInput,
): Promise<string[]> {
  const questions = await prisma.question.findMany({
    where: {
      deletedAt: null,
      properties: { path: ["groupId"], equals: groupId },
      form: formWhere,
    },
    select: { formId: true, form: { select: { title: true } } },
    distinct: ["formId"],
    take: 3,
  });
  return questions.map((q) => `"${q.form.title}"`);
}

// ─── Read ────────────────────────────────────────────────────────────────────

/** The user's own groups. */
export async function getUserGroups() {
  const userId = await requireUserId();
  return prisma.group.findMany({
    where: { userId },
    select: {
      id: true,
      name: true,
      updatedAt: true,
      _count: { select: { members: true, teams: true } },
    },
    orderBy: { name: "asc" },
  });
}

/** Other users' groups shared with a team the user is on. */
export async function getSharedGroups() {
  const userId = await requireUserId();
  const groups = await prisma.group.findMany({
    where: sharedGroupsWhere(userId),
    select: {
      id: true,
      name: true,
      user: { select: { name: true, email: true } },
      teams: viewerTeamsSelect(userId),
      _count: { select: { members: true } },
    },
    orderBy: { name: "asc" },
  });
  return groups.map(({ user, teams, ...group }) => ({
    ...group,
    ownerName: displayName(user),
    teamNames: teams.map((t) => t.team.name),
    canEdit: teams.some((t) => t.canEdit),
  }));
}

/**
 * A group the user owns or that is shared with one of their teams. Only
 * users who can edit it get its team assignments and the teams it could
 * still be shared with; `canManage` marks the assignments they may change
 * (all of them for the owner, otherwise the teams they own or admin).
 */
export async function getGroupById(groupId: string) {
  const userId = await requireUserId();
  const group = await prisma.group.findFirst({
    where: { id: groupId, OR: [{ userId }, sharedGroupsWhere(userId)] },
    select: {
      id: true,
      name: true,
      userId: true,
      user: { select: { name: true, email: true } },
      members: { select: memberSelect, orderBy: { position: "asc" } },
      teams: {
        select: {
          canEdit: true,
          team: {
            select: {
              id: true,
              name: true,
              members: {
                where: { userId },
                select: { role: true },
              },
            },
          },
        },
        orderBy: { assignedAt: "asc" },
      },
    },
  });
  if (!group) return null;

  const isOwner = group.userId === userId;
  const canEdit =
    isOwner || group.teams.some((t) => t.canEdit && t.team.members.length > 0);
  const managerRoles: readonly string[] = COLLECTION_MANAGER_ROLES;
  const teams = canEdit
    ? group.teams.map(({ canEdit: teamCanEdit, team }) => ({
        id: team.id,
        name: team.name,
        canEdit: teamCanEdit,
        canManage:
          isOwner || team.members.some((m) => managerRoles.includes(m.role)),
      }))
    : [];
  const sharedTeamIds = group.teams.map((t) => t.team.id);
  const shareableTeams = canEdit
    ? await prisma.team.findMany({
        where: {
          id: { notIn: sharedTeamIds },
          members: {
            some: { userId, role: { in: [...COLLECTION_MANAGER_ROLES] } },
          },
        },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      })
    : [];

  return {
    id: group.id,
    name: group.name,
    members: group.members,
    isOwner,
    canEdit,
    ownerName: isOwner ? null : displayName(group.user),
    teams,
    shareableTeams,
  };
}

/**
 * Groups the user may choose for a dropdown on this form: groups the live
 * form can use (the creator's own, or shared with a team the form is shared
 * with or the creator is on) that the user can also see (their own, or shared with a team they're
 * on). Whatever is picked here shows up for respondents, and nobody sees
 * another user's private group.
 */
export async function getGroupsForForm(formId: string) {
  const userId = await requireUserId();
  const form = await prisma.form.findFirst({
    where: { id: formId, ...editableFormsWhere(userId) },
    select: { id: true, userId: true },
  });
  if (!form) return { groups: [], isCreator: false };

  const isCreator = form.userId === userId;
  const groups = await prisma.group.findMany({
    where: {
      AND: [
        formGroupsWhere(form),
        { OR: [{ userId }, sharedGroupsWhere(userId)] },
      ],
    },
    select: {
      id: true,
      name: true,
      userId: true,
      user: { select: { name: true, email: true } },
      teams: viewerTeamsSelect(userId),
      _count: { select: { members: true } },
    },
    orderBy: { name: "asc" },
  });

  return {
    isCreator,
    groups: groups.map(({ user, userId: ownerId, teams, ...group }) => ({
      ...group,
      isOwn: ownerId === userId,
      canEdit: ownerId === userId || teams.some((t) => t.canEdit),
      ownerName: ownerId === userId ? null : displayName(user),
    })),
  };
}

// ─── Create / rename / delete ────────────────────────────────────────────────

export async function createGroup(
  name: string,
): Promise<{ id: string; name: string } | { error: string }> {
  const userId = await requireUserId();
  const invalid = validateGroupName(name);
  if (invalid) return { error: invalid };

  const group = await prisma.group.create({
    data: { name: name.trim(), userId },
    select: { id: true, name: true },
  });
  revalidatePath("/dashboard/groups");
  return group;
}

export async function renameGroup(
  groupId: string,
  name: string,
): Promise<{ name: string } | { error: string }> {
  const userId = await requireUserId();
  const invalid = validateGroupName(name);
  if (invalid) return { error: invalid };

  const { count } = await prisma.group.updateMany({
    where: { id: groupId, ...editableGroupsWhere(userId) },
    data: { name: name.trim() },
  });
  if (count === 0) return { error: "Group not found" };

  revalidatePath("/dashboard/groups");
  revalidatePath(`/dashboard/groups/${groupId}`);
  return { name: name.trim() };
}

/**
 * Deletes a group and its names. Refused while any form that can use the
 * group has a question taking its options from it, since deleting it would
 * empty that dropdown (and free every name taken on it).
 */
export async function deleteGroup(
  groupId: string,
): Promise<{ deleted: true } | { error: string }> {
  const userId = await requireUserId();
  const group = await prisma.group.findFirst({
    where: { id: groupId, userId },
    select: { teams: { select: { teamId: true } } },
  });
  if (!group) return { error: "Group not found" };

  const titles = await formsUsingGroup(groupId, {
    OR: [
      { userId },
      formsReachingTeamGroupsWhere(group.teams.map((t) => t.teamId)),
    ],
  });
  if (titles.length > 0) {
    return {
      error: `This group is used by ${titles.join(", ")}. Change those questions first.`,
    };
  }

  await prisma.group.delete({ where: { id: groupId } });
  revalidatePath("/dashboard/groups");
  return { deleted: true };
}

// ─── Sharing ─────────────────────────────────────────────────────────────────

/**
 * Shares a group the user can edit with a team they own or admin, letting
 * its members use the group, or also edit it when `canEdit` is set.
 */
export async function shareGroupWithTeam(
  groupId: string,
  teamId: string,
  canEdit = false,
): Promise<{ shared: true } | { error: string }> {
  const userId = await requireUserId();
  const group = await prisma.group.findFirst({
    where: { id: groupId, ...editableGroupsWhere(userId) },
    select: { id: true },
  });
  if (!group) return { error: "Group not found" };

  if (!(await managesTeam(userId, teamId))) {
    return { error: "You must be a team owner or admin to share with it" };
  }

  await prisma.groupTeam.upsert({
    where: { groupId_teamId: { groupId, teamId } },
    update: { canEdit },
    create: { groupId, teamId, canEdit },
  });
  revalidatePath("/dashboard/groups");
  revalidatePath(`/dashboard/groups/${groupId}`);
  return { shared: true };
}

/**
 * Whether the user may change or remove the group's sharing with this team:
 * the owner may for any team; someone else who can edit the group only for
 * teams they own or admin. Returns the group's owner and shared team ids.
 */
async function findManageableShare(
  userId: string,
  groupId: string,
  teamId: string,
): Promise<{ ownerId: string; teamIds: string[] } | { error: string }> {
  const group = await prisma.group.findFirst({
    where: { id: groupId, ...editableGroupsWhere(userId) },
    select: { userId: true, teams: { select: { teamId: true } } },
  });
  if (!group) return { error: "Group not found" };

  const teamIds = group.teams.map((t) => t.teamId);
  if (!teamIds.includes(teamId)) {
    return { error: "This group isn't shared with that team" };
  }
  if (group.userId !== userId && !(await managesTeam(userId, teamId))) {
    return {
      error: "Only the group's owner or the team's owners and admins can change this",
    };
  }
  return { ownerId: group.userId, teamIds };
}

/** Gives a team the group is shared with edit access, or takes it away. */
export async function setGroupTeamAccess(
  groupId: string,
  teamId: string,
  canEdit: boolean,
): Promise<{ canEdit: boolean } | { error: string }> {
  const userId = await requireUserId();
  const share = await findManageableShare(userId, groupId, teamId);
  if ("error" in share) return share;

  await prisma.groupTeam.updateMany({
    where: { groupId, teamId },
    data: { canEdit },
  });
  revalidatePath("/dashboard/groups");
  revalidatePath(`/dashboard/groups/${groupId}`);
  return { canEdit };
}

/**
 * Stops sharing a group with a team. Refused while a form not created by
 * the group's owner reaches the group only through this team and uses it,
 * since that dropdown would go empty.
 */
export async function unshareGroupFromTeam(
  groupId: string,
  teamId: string,
): Promise<{ unshared: true } | { error: string }> {
  const userId = await requireUserId();
  const share = await findManageableShare(userId, groupId, teamId);
  if ("error" in share) return share;

  const otherTeamIds = share.teamIds.filter((id) => id !== teamId);
  const titles = await formsUsingGroup(groupId, {
    // The owner's forms can always use their own group.
    userId: { not: share.ownerId },
    AND: [
      formsReachingTeamGroupsWhere([teamId]),
      ...(otherTeamIds.length > 0
        ? [{ NOT: formsReachingTeamGroupsWhere(otherTeamIds) }]
        : []),
    ],
  });
  if (titles.length > 0) {
    return {
      error: `This team's forms use this group: ${titles.join(", ")}. Change those questions first.`,
    };
  }

  await prisma.groupTeam.deleteMany({ where: { groupId, teamId } });
  revalidatePath("/dashboard/groups");
  revalidatePath(`/dashboard/groups/${groupId}`);
  return { unshared: true };
}

// ─── Members ─────────────────────────────────────────────────────────────────

/**
 * Replaces a group's names with `members`, in that order. Entries with the
 * id of an existing member keep that id (so a rename stays the same member);
 * entries without one are added; existing members left out are removed.
 * Anyone who can edit the group can do this.
 */
export async function saveGroupMembers(
  groupId: string,
  members: { id?: string; label: string }[],
): Promise<
  | { members: { id: string; label: string; position: number }[] }
  | { error: string }
> {
  const userId = await requireUserId();

  const invalid = validateMemberLabels(members.map((m) => m.label));
  if (invalid) return { error: invalid };

  const group = await prisma.group.findFirst({
    where: { id: groupId, ...editableGroupsWhere(userId) },
    select: { id: true, members: { select: { id: true, label: true } } },
  });
  if (!group) return { error: "Group not found" };

  const existing = new Map(group.members.map((m) => [m.id, m.label]));
  const incoming = members.map((m, position) => ({
    // An unknown id (e.g. from another group) is treated as a new name.
    id: m.id && existing.has(m.id) ? m.id : undefined,
    label: m.label.trim(),
    position,
  }));
  const keptIds = new Set(incoming.flatMap((m) => (m.id ? [m.id] : [])));
  const removedIds = group.members
    .map((m) => m.id)
    .filter((id) => !keptIds.has(id));
  const renamed = incoming.filter(
    (m) => m.id && existing.get(m.id) !== m.label,
  );

  await prisma.$transaction(async (tx) => {
    if (removedIds.length > 0) {
      await tx.groupMember.deleteMany({ where: { id: { in: removedIds } } });
    }
    // Labels are unique per group, so swapping two names would clash
    // mid-update. Park renamed members on a placeholder label first.
    for (const m of renamed) {
      await tx.groupMember.update({
        where: { id: m.id },
        data: { label: `__renaming__${m.id}` },
      });
    }
    for (const m of incoming) {
      if (m.id) {
        await tx.groupMember.update({
          where: { id: m.id },
          data: { label: m.label, position: m.position },
        });
      }
    }
    const added = incoming.filter((m) => !m.id);
    if (added.length > 0) {
      await tx.groupMember.createMany({
        data: added.map((m) => ({
          groupId,
          label: m.label,
          position: m.position,
        })),
      });
    }
    await tx.group.update({
      where: { id: groupId },
      data: { updatedAt: new Date() },
    });
  });

  revalidatePath("/dashboard/groups");
  revalidatePath(`/dashboard/groups/${groupId}`);

  const saved = await prisma.groupMember.findMany({
    where: { groupId },
    select: memberSelect,
    orderBy: { position: "asc" },
  });
  return { members: saved };
}
