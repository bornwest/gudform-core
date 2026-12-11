"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowDownAZ, ArrowLeft, Plus, Users, X } from "lucide-react";
import { toast } from "sonner";

import {
  getGroupById,
  saveGroupMembers,
  shareGroupWithTeam,
  unshareGroupFromTeam,
} from "@/actions/group-actions";
import {
  GROUP_MAX_MEMBERS,
  GROUP_MEMBER_LABEL_MAX_LENGTH,
  parseMemberLines,
  validateMemberLabels,
} from "@/lib/groups";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

type Row = { key: string; id?: string; label: string };
type TeamRef = { id: string; name: string };

function snapshot(rows: Row[]): string {
  return JSON.stringify(rows.map((r) => [r.id ?? null, r.label.trim()]));
}

export default function GroupPage() {
  const params = useParams();
  const groupId = params.groupId as string;

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [saved, setSaved] = useState("[]");
  const [pasteText, setPasteText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();

  // Only the owner edits the names and manages sharing; team members get a
  // read-only view.
  const [isOwner, setIsOwner] = useState(true);
  const [ownerName, setOwnerName] = useState<string | null>(null);
  const [teams, setTeams] = useState<TeamRef[]>([]);
  const [shareableTeams, setShareableTeams] = useState<TeamRef[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [isSharing, startSharing] = useTransition();

  const loadRows = useCallback(
    (members: { id: string; label: string }[]) => {
      const next = members.map((m) => ({ key: m.id, id: m.id, label: m.label }));
      setRows(next);
      setSaved(snapshot(next));
    },
    [],
  );

  useEffect(() => {
    getGroupById(groupId)
      .then((group) => {
        if (!group) {
          setNotFound(true);
          return;
        }
        setGroupName(group.name);
        loadRows(group.members);
        setIsOwner(group.isOwner);
        setOwnerName(group.ownerName);
        setTeams(group.teams);
        setShareableTeams(group.shareableTeams);
      })
      .catch(() => toast.error("Failed to load group"))
      .finally(() => setLoading(false));
  }, [groupId, loadRows]);

  const isDirty = useMemo(() => snapshot(rows) !== saved, [rows, saved]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  const handleAdd = () => {
    const names = parseMemberLines(pasteText);
    if (names.length === 0) return;
    const existing = new Set(rows.map((r) => r.label.trim().toLowerCase()));
    const added: Row[] = [];
    let skipped = 0;
    for (const name of names) {
      const key = name.toLowerCase();
      if (existing.has(key)) {
        skipped++;
        continue;
      }
      existing.add(key);
      added.push({ key: crypto.randomUUID(), label: name });
    }
    setRows((prev) => [...prev, ...added]);
    setPasteText("");
    setError(null);
    if (skipped > 0) {
      toast.info(
        `Added ${added.length}; skipped ${skipped} already in the list`,
      );
    }
  };

  const handleSave = () => {
    const invalid = validateMemberLabels(rows.map((r) => r.label));
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    startSaving(async () => {
      try {
        const result = await saveGroupMembers(
          groupId,
          rows.map((r) => ({ id: r.id, label: r.label })),
        );
        if ("error" in result) {
          setError(result.error);
          return;
        }
        loadRows(result.members);
        toast.success("Group saved");
      } catch {
        toast.error("Failed to save group");
      }
    });
  };

  const handleShare = () => {
    const team = shareableTeams.find((t) => t.id === selectedTeamId);
    if (!team) return;
    startSharing(async () => {
      try {
        const result = await shareGroupWithTeam(groupId, team.id);
        if ("error" in result) {
          toast.error(result.error);
          return;
        }
        setTeams((prev) => [...prev, team]);
        setShareableTeams((prev) => prev.filter((t) => t.id !== team.id));
        setSelectedTeamId("");
        toast.success(`Shared with ${team.name}`);
      } catch {
        toast.error("Failed to share group");
      }
    });
  };

  const handleUnshare = (team: TeamRef) => {
    startSharing(async () => {
      try {
        const result = await unshareGroupFromTeam(groupId, team.id);
        if ("error" in result) {
          toast.error(result.error);
          return;
        }
        setTeams((prev) => prev.filter((t) => t.id !== team.id));
        setShareableTeams((prev) =>
          [...prev, team].sort((a, b) => a.name.localeCompare(b.name)),
        );
        toast.success(`No longer shared with ${team.name}`);
      } catch {
        toast.error("Failed to stop sharing group");
      }
    });
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="py-20 text-center">
        <p className="font-medium">Group not found</p>
        <Link
          href="/dashboard/groups"
          className="mt-2 inline-block text-sm text-primary hover:underline"
        >
          Back to groups
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <Link
        href="/dashboard/groups"
        className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="mr-1 size-4" />
        Groups
      </Link>

      <div className="mt-2 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight">
            {groupName}
          </h1>
          <p className="text-muted-foreground">
            {rows.length} name{rows.length !== 1 ? "s" : ""}
            {!isOwner && ownerName && <> &middot; shared by {ownerName}</>}
          </p>
        </div>
        {isOwner && (
          <Button onClick={handleSave} disabled={isSaving || !isDirty}>
            {isSaving ? "Saving…" : "Save"}
          </Button>
        )}
      </div>

      {!isOwner && (
        <p className="mt-3 text-sm text-muted-foreground">
          This group is shared with your team. You can use it on your
          team&apos;s forms, but only its owner can change it.
        </p>
      )}

      {error && (
        <p className="mt-3 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {isOwner && (
        <Card className="mt-6 space-y-3 p-5">
          <Label htmlFor="add-names">Add names</Label>
          <Textarea
            id="add-names"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={"One name per line, e.g.\nAda Lovelace\nAlan Turing"}
            rows={5}
          />
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Paste from a spreadsheet or type one per line. Up to{" "}
              {GROUP_MAX_MEMBERS} names.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={handleAdd}
              disabled={!pasteText.trim()}
            >
              <Plus className="mr-1 size-4" />
              Add
            </Button>
          </div>
        </Card>
      )}

      <Card className="mt-4 p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Names</h2>
          <Button
            variant="ghost"
            size="sm"
            className={isOwner ? undefined : "hidden"}
            disabled={rows.length < 2}
            onClick={() =>
              setRows((prev) =>
                [...prev].sort((a, b) =>
                  a.label.trim().localeCompare(b.label.trim()),
                ),
              )
            }
          >
            <ArrowDownAZ className="mr-1 size-4" />
            Sort A–Z
          </Button>
        </div>
        {rows.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            {isOwner ? "No names yet. Add some above." : "No names yet."}
          </p>
        ) : !isOwner ? (
          <ul className="mt-3 divide-y text-sm">
            {rows.map((row) => (
              <li key={row.key} className="py-2">
                {row.label}
              </li>
            ))}
          </ul>
        ) : (
          <ul className="mt-3 space-y-2">
            {rows.map((row) => (
              <li key={row.key} className="flex items-center gap-2">
                <Input
                  value={row.label}
                  maxLength={GROUP_MEMBER_LABEL_MAX_LENGTH}
                  aria-label="Name"
                  onChange={(e) => {
                    const label = e.target.value;
                    setRows((prev) =>
                      prev.map((r) => (r.key === row.key ? { ...r, label } : r)),
                    );
                  }}
                  className="h-9"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-9 shrink-0"
                  aria-label={`Remove ${row.label}`}
                  onClick={() =>
                    setRows((prev) => prev.filter((r) => r.key !== row.key))
                  }
                >
                  <X className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {isOwner && (
        <Card className="mt-4 space-y-3 p-5">
          <div>
            <h2 className="text-sm font-semibold">Teams</h2>
            <p className="text-xs text-muted-foreground">
              Members of these teams can use this group on their forms. Only
              you can change it.
            </p>
          </div>
          {teams.length > 0 && (
            <ul className="space-y-2">
              {teams.map((team) => (
                <li
                  key={team.id}
                  className="flex items-center justify-between rounded-lg border px-3 py-2"
                >
                  <span className="flex items-center gap-2 text-sm">
                    <Users className="size-4 text-muted-foreground" />
                    {team.name}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label={`Stop sharing with ${team.name}`}
                    disabled={isSharing}
                    onClick={() => handleUnshare(team)}
                  >
                    <X className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {shareableTeams.length > 0 ? (
            <div className="flex items-center gap-2">
              <Select value={selectedTeamId} onValueChange={setSelectedTeamId}>
                <SelectTrigger className="w-[250px]">
                  <SelectValue placeholder="Choose a team" />
                </SelectTrigger>
                <SelectContent>
                  {shareableTeams.map((team) => (
                    <SelectItem key={team.id} value={team.id}>
                      {team.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                onClick={handleShare}
                disabled={!selectedTeamId || isSharing}
              >
                <Plus className="mr-1 size-4" />
                Share
              </Button>
            </div>
          ) : (
            teams.length === 0 && (
              <p className="text-sm text-muted-foreground">
                You can share a group with teams you own or admin.
              </p>
            )
          )}
        </Card>
      )}
    </div>
  );
}
