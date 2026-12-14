"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { List, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  createGroup,
  deleteGroup,
  getSharedGroups,
  getUserGroups,
  renameGroup,
} from "@/actions/group-actions";
import { GROUP_NAME_MAX_LENGTH } from "@/lib/groups";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

type GroupSummary = Awaited<ReturnType<typeof getUserGroups>>[number];
type SharedGroup = Awaited<ReturnType<typeof getSharedGroups>>[number];

export default function GroupsPage() {
  const router = useRouter();
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [sharedGroups, setSharedGroups] = useState<SharedGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");

  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<GroupSummary | null>(null);

  useEffect(() => {
    Promise.all([getUserGroups(), getSharedGroups()])
      .then(([own, shared]) => {
        setGroups(own);
        setSharedGroups(shared);
      })
      .catch(() => toast.error("Failed to load groups"))
      .finally(() => setLoading(false));
  }, []);

  const handleCreate = () => {
    if (!newName.trim()) return;
    startTransition(async () => {
      const result = await createGroup(newName);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setShowCreate(false);
      setNewName("");
      router.push(`/dashboard/groups/${result.id}`);
    });
  };

  const handleRename = () => {
    if (!renameId || !renameName.trim()) return;
    const id = renameId;
    startTransition(async () => {
      const result = await renameGroup(id, renameName);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      const rename = <T extends { id: string; name: string }>(prev: T[]) =>
        prev
          .map((g) => (g.id === id ? { ...g, name: result.name } : g))
          .sort((a, b) => a.name.localeCompare(b.name));
      setGroups(rename);
      setSharedGroups(rename);
      setRenameId(null);
      toast.success("Group renamed");
    });
  };

  const handleDelete = () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    startTransition(async () => {
      try {
        const result = await deleteGroup(id);
        if ("error" in result) {
          toast.error(result.error);
          setDeleteTarget(null);
          return;
        }
        setGroups((prev) => prev.filter((g) => g.id !== id));
        setDeleteTarget(null);
        toast.success("Group deleted");
      } catch {
        toast.error("Failed to delete group");
      }
    });
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Groups</h1>
          <p className="text-muted-foreground">
            Reusable lists of names, such as your employees, for dropdown
            questions
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)} disabled={isPending}>
          <Plus className="mr-2 size-4" />
          New Group
        </Button>
      </div>

      {loading ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[110px] rounded-xl" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed p-10 text-center">
          <p className="font-medium">No groups yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Create a group, then paste in a list of names.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((group) => (
            <Card
              key={group.id}
              className="group relative cursor-pointer p-5 transition-shadow hover:shadow-md"
              onClick={() => router.push(`/dashboard/groups/${group.id}`)}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="rounded-lg bg-gradient-to-br from-sky-500/10 to-indigo-500/10 p-2">
                    <List className="size-5 text-sky-600 dark:text-sky-400" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold">{group.name}</h3>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {group._count.members} name
                      {group._count.members !== 1 ? "s" : ""}
                      {group._count.teams > 0 && (
                        <>
                          {" "}
                          &middot; shared with {group._count.teams} team
                          {group._count.teams !== 1 ? "s" : ""}
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    asChild
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Button
                      variant="ghost"
                      size="sm"
                      className="size-8 p-0 opacity-0 group-hover:opacity-100"
                      aria-label={`Actions for ${group.name}`}
                    >
                      <MoreHorizontal className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenameId(group.id);
                        setRenameName(group.name);
                      }}
                    >
                      <Pencil className="mr-2 size-4" />
                      Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget(group);
                      }}
                    >
                      <Trash2 className="mr-2 size-4" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Groups other people shared with the user's teams */}
      {!loading && sharedGroups.length > 0 && (
        <div className="mt-10">
          <h2 className="text-lg font-semibold">Shared with you</h2>
          <p className="text-sm text-muted-foreground">
            You can use these on your team&apos;s forms. Only their owners, and
            teams given edit access, can change them.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sharedGroups.map((group) => (
              <Card
                key={group.id}
                className="group relative cursor-pointer p-5 transition-shadow hover:shadow-md"
                onClick={() => router.push(`/dashboard/groups/${group.id}`)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="rounded-lg bg-muted p-2">
                      <List className="size-5 text-muted-foreground" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="flex items-center gap-2 font-semibold">
                        <span className="truncate">{group.name}</span>
                        {group.canEdit && (
                          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                            Can edit
                          </span>
                        )}
                      </h3>
                      <p className="mt-0.5 truncate text-sm text-muted-foreground">
                        {group._count.members} name
                        {group._count.members !== 1 ? "s" : ""} &middot;{" "}
                        {group.ownerName}, via {group.teamNames.join(", ")}
                      </p>
                    </div>
                  </div>
                  {group.canEdit && (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        asChild
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          variant="ghost"
                          size="sm"
                          className="size-8 p-0 opacity-0 group-hover:opacity-100"
                          aria-label={`Actions for ${group.name}`}
                        >
                          <MoreHorizontal className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onClick={(e) => {
                            e.stopPropagation();
                            setRenameId(group.id);
                            setRenameName(group.name);
                          }}
                        >
                          <Pencil className="mr-2 size-4" />
                          Rename
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Create */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Group</DialogTitle>
          </DialogHeader>
          <Input
            placeholder="e.g. Employees"
            value={newName}
            maxLength={GROUP_NAME_MAX_LENGTH}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleCreate()}
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={isPending || !newName.trim()}
            >
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename */}
      <Dialog
        open={renameId !== null}
        onOpenChange={(open) => !open && setRenameId(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename Group</DialogTitle>
          </DialogHeader>
          <Input
            value={renameName}
            maxLength={GROUP_NAME_MAX_LENGTH}
            onChange={(e) => setRenameName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleRename()}
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameId(null)}>
              Cancel
            </Button>
            <Button
              onClick={handleRename}
              disabled={isPending || !renameName.trim()}
            >
              Rename
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete */}
      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete &ldquo;{deleteTarget?.name}&rdquo;?</DialogTitle>
            <DialogDescription>
              This deletes the group and its {deleteTarget?._count.members ?? 0}{" "}
              names. It can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={isPending}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
