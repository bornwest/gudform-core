"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { getGroupsForForm } from "@/actions/group-actions";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

import type { QuestionProperties } from "./types";

type FormGroups = Awaited<ReturnType<typeof getGroupsForForm>>;

/**
 * Lets a dropdown take its options from a group instead of a typed list.
 * Sets `groupId` ("" while no group is picked yet) and `uniqueOptions`.
 * The picker lists only groups this form can use: the creator's own groups,
 * and groups shared with a team the form is shared with.
 */
export function GroupSourceEditor({
  formId,
  properties,
  onChange,
}: {
  formId: string;
  properties: QuestionProperties;
  onChange: (updates: Partial<QuestionProperties>) => void;
}) {
  const usesGroup = typeof properties.groupId === "string";
  const groupId: string = usesGroup ? properties.groupId : "";
  const [data, setData] = useState<FormGroups | null>(null);

  useEffect(() => {
    if (!usesGroup || data) return;
    getGroupsForForm(formId)
      .then(setData)
      .catch(() => setData({ groups: [], isCreator: false }));
  }, [usesGroup, data, formId]);

  const groups = data?.groups ?? null;
  const selected = groups?.find((g) => g.id === groupId);

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Options</Label>
        <div className="flex gap-2">
          {[
            { value: false, title: "Typed list", hint: "Enter the options here" },
            { value: true, title: "From a group", hint: "Use a list of names" },
          ].map((option) => (
            <button
              key={option.title}
              type="button"
              aria-pressed={usesGroup === option.value}
              onClick={() => {
                if (usesGroup === option.value) return;
                onChange(
                  option.value
                    ? { groupId: "", allowOther: false }
                    : { groupId: undefined, uniqueOptions: undefined },
                );
              }}
              className={`flex-1 rounded-lg border-2 px-3 py-2.5 text-left text-sm transition-colors ${
                usesGroup === option.value
                  ? "border-primary bg-primary/5 text-primary"
                  : "border-transparent bg-muted/50 hover:border-muted-foreground/20"
              }`}
            >
              <div className="font-semibold">{option.title}</div>
              <div className="text-xs text-muted-foreground">{option.hint}</div>
            </button>
          ))}
        </div>
      </div>

      {usesGroup && (
        <>
          <div className="space-y-2">
            <Label htmlFor="group-source">Group</Label>
            {groups === null ? (
              <p className="text-sm text-muted-foreground">Loading groups…</p>
            ) : groups.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No groups can be used on this form yet.{" "}
                {data?.isCreator ? (
                  <>
                    <Link
                      href="/dashboard/groups"
                      target="_blank"
                      className="text-primary hover:underline"
                    >
                      Create one
                    </Link>
                    , then come back.
                  </>
                ) : (
                  <>
                    Ask a group&apos;s owner to share it with this form&apos;s
                    team.
                  </>
                )}
              </p>
            ) : (
              <Select
                value={groupId || undefined}
                onValueChange={(value) => onChange({ groupId: value })}
              >
                <SelectTrigger id="group-source">
                  <SelectValue placeholder="Choose a group" />
                </SelectTrigger>
                <SelectContent>
                  {groups.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.name} ({g._count.members})
                      {g.ownerName ? ` · ${g.ownerName}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {groupId && groups && !selected && (
              <p className="text-xs text-amber-600 dark:text-amber-500">
                This question uses a group you can&apos;t see here. If it
                isn&apos;t the form creator&apos;s or shared with this
                form&apos;s team, respondents won&apos;t see any names.
              </p>
            )}
            {selected && (
              <p className="text-xs text-muted-foreground">
                Respondents see the {selected._count.members} names in this
                group. Changes to the group show up on the form straight away.{" "}
                <Link
                  href={`/dashboard/groups/${selected.id}`}
                  target="_blank"
                  className="text-primary hover:underline"
                >
                  {selected.canEdit ? "Edit group" : "View group"}
                </Link>
              </p>
            )}
            {groups !== null && !data?.isCreator && (
              <p className="text-xs text-muted-foreground">
                To use one of your own groups here, share it with this
                form&apos;s team on the Groups page.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between rounded-lg border p-4">
            <div>
              <Label htmlFor="unique-options" className="cursor-pointer">
                Each name can be picked only once
              </Label>
              <p className="text-sm text-muted-foreground">
                First come, first served. Taken names disappear from the list,
                and deleting a response frees its name.
              </p>
            </div>
            <Switch
              id="unique-options"
              checked={properties.uniqueOptions === true}
              onCheckedChange={(checked) =>
                onChange({ uniqueOptions: checked || undefined })
              }
            />
          </div>
        </>
      )}
    </div>
  );
}
