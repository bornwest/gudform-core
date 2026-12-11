"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { fillPendingNames, getNameView } from "@/actions/name-view-actions";
import { formatChoiceAnswerForDisplay } from "@/lib/choice-answers";
import { cn, formatDate } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

type NameView = NonNullable<Awaited<ReturnType<typeof getNameView>>>;
type ViewResponse = NonNullable<
  NameView["views"][number]["rows"][number]["response"]
>;
type Filter = "all" | "picked" | "pending";
type Drafts = Record<string, Record<string, string>>;

/**
 * Every name in a one-per-name question's group, with the response that
 * picked it or "Pending". Form admins can type answers for pending names
 * and save them all at once.
 */
export function ByNameView({
  formId,
  onSaved,
}: {
  formId: string;
  /** Called after new responses are saved, to refresh the rest of the page. */
  onSaved: () => void;
}) {
  const [data, setData] = useState<NameView | null>(null);
  const [loading, setLoading] = useState(true);
  const [questionId, setQuestionId] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [drafts, setDrafts] = useState<Drafts>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [isSaving, startSaving] = useTransition();

  const load = useCallback(async () => {
    try {
      const view = await getNameView(formId);
      setData(view);
      setQuestionId((prev) =>
        view?.views.some((v) => v.questionId === prev)
          ? prev
          : (view?.views[0]?.questionId ?? ""),
      );
    } catch {
      toast.error("Failed to load names");
    } finally {
      setLoading(false);
    }
  }, [formId]);

  useEffect(() => {
    load();
  }, [load]);

  const view = data?.views.find((v) => v.questionId === questionId);
  const pickedCount = view?.rows.filter((r) => r.response).length ?? 0;

  const rows = useMemo(() => {
    if (!view) return [];
    if (filter === "picked") return view.rows.filter((r) => r.response);
    if (filter === "pending") return view.rows.filter((r) => !r.response);
    return view.rows;
  }, [view, filter]);

  // Admins fill in pending names unless the form needs answers this page
  // can't take.
  const fillNote = !data?.canFill
    ? null
    : data.multipleNameQuestions
      ? "This form has more than one one-per-name question, so names can't be filled in here."
      : data.fillBlockedBy.length > 0
        ? `Names can't be filled in here because these required questions need the form itself: ${data.fillBlockedBy.join(", ")}.`
        : data.fillQuestions.length === 0
          ? "This form has no other questions to fill in."
          : null;
  const canFill = !!data?.canFill && fillNote === null;

  const filledEntries = Object.entries(drafts)
    .filter(
      ([memberId, answers]) =>
        view?.rows.some((r) => r.memberId === memberId && !r.response) &&
        Object.values(answers).some((v) => v.trim()),
    )
    .map(([memberId, answers]) => ({ memberId, answers }));

  const setDraft = (memberId: string, id: string, value: string) => {
    setDrafts((prev) => ({
      ...prev,
      [memberId]: { ...prev[memberId], [id]: value },
    }));
    setRowErrors((prev) => {
      if (!prev[memberId]) return prev;
      const next = { ...prev };
      delete next[memberId];
      return next;
    });
  };

  const handleSave = () => {
    if (filledEntries.length === 0) return;
    startSaving(async () => {
      try {
        const result = await fillPendingNames(formId, questionId, filledEntries);
        if ("error" in result) {
          toast.error(result.error);
          return;
        }
        // Saved rows leave the drafts; failed ones keep what was typed.
        setDrafts((prev) => {
          const next = { ...prev };
          for (const id of result.saved) delete next[id];
          return next;
        });
        setRowErrors(
          Object.fromEntries(result.failed.map((f) => [f.memberId, f.error])),
        );
        if (result.saved.length > 0) {
          toast.success(
            `Saved ${result.saved.length} response${result.saved.length !== 1 ? "s" : ""}`,
          );
          onSaved();
        }
        if (result.failed.length > 0) {
          toast.error(
            `${result.failed.length} couldn't be saved. See the highlighted rows.`,
          );
        }
        await load();
      } catch {
        toast.error("Failed to save. Please try again.");
      }
    });
  };

  if (loading) {
    return <Skeleton className="h-[300px] rounded-xl" />;
  }
  if (!data || !view) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        This form has no question where each name can be picked only once.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {data.views.length > 1 && (
            <Select
              value={questionId}
              onValueChange={(value) => {
                setQuestionId(value);
                setDrafts({});
                setRowErrors({});
              }}
            >
              <SelectTrigger className="w-[260px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {data.views.map((v) => (
                  <SelectItem key={v.questionId} value={v.questionId}>
                    {v.title || "Untitled question"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">
              {pickedCount} of {view.rows.length}
            </span>{" "}
            picked
            {view.groupName && <> from &ldquo;{view.groupName}&rdquo;</>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-md border p-0.5">
            {(["all", "picked", "pending"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={cn(
                  "rounded px-3 py-1 text-sm capitalize",
                  filter === f
                    ? "bg-muted font-medium"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {f}
              </button>
            ))}
          </div>
          {canFill && (
            <Button
              size="sm"
              onClick={handleSave}
              disabled={isSaving || filledEntries.length === 0}
            >
              {isSaving
                ? "Saving…"
                : filledEntries.length > 0
                  ? `Save ${filledEntries.length} filled in`
                  : "Save"}
            </Button>
          )}
        </div>
      </div>

      {canFill ? (
        <p className="text-xs text-muted-foreground">
          As an admin of this form you can fill in answers for pending names,
          even while the form is closed. Each one is saved as a response.
        </p>
      ) : (
        fillNote && <p className="text-xs text-muted-foreground">{fillNote}</p>
      )}

      {!view.groupName && (
        <p className="text-sm text-amber-600 dark:text-amber-500">
          This question&apos;s group can&apos;t be found, so no names are
          listed. It may have been unshared from this form&apos;s team.
        </p>
      )}

      {rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {filter === "pending"
            ? "Every name has been picked."
            : filter === "picked"
              ? "Nobody has been picked yet."
              : "This group has no names."}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[220px]">Name</TableHead>
              <TableHead className="w-[110px]">Status</TableHead>
              <TableHead>Answers</TableHead>
              <TableHead className="w-[170px]">Submitted</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                key={row.memberId}
                className={cn(
                  "align-top",
                  rowErrors[row.memberId] && "bg-destructive/5",
                )}
              >
                <TableCell className="font-medium">{row.label}</TableCell>
                <TableCell>
                  {row.response ? (
                    <Badge className="bg-green-100 text-green-700 hover:bg-green-100 dark:bg-green-900/30 dark:text-green-400">
                      Picked
                    </Badge>
                  ) : (
                    <Badge variant="secondary">Pending</Badge>
                  )}
                </TableCell>
                <TableCell>
                  {row.response ? (
                    <ResponseAnswers response={row.response} />
                  ) : canFill ? (
                    <div className="space-y-2">
                      {data.fillQuestions.map((q) => {
                        const value = drafts[row.memberId]?.[q.id] ?? "";
                        const label = `${q.title || "Untitled question"}${q.required ? " *" : ""}`;
                        return (
                          <div key={q.id}>
                            {data.fillQuestions.length > 1 && (
                              <div className="mb-1 text-xs text-muted-foreground">
                                {label}
                              </div>
                            )}
                            {q.type === "LONG_TEXT" ? (
                              <Textarea
                                value={value}
                                rows={2}
                                aria-label={`${label} for ${row.label}`}
                                placeholder={
                                  data.fillQuestions.length === 1
                                    ? label
                                    : undefined
                                }
                                onChange={(e) =>
                                  setDraft(row.memberId, q.id, e.target.value)
                                }
                              />
                            ) : (
                              <Input
                                value={value}
                                className="h-9"
                                type={q.type === "EMAIL" ? "email" : "text"}
                                inputMode={
                                  q.type === "NUMBER"
                                    ? "decimal"
                                    : q.type === "PHONE"
                                      ? "tel"
                                      : undefined
                                }
                                aria-label={`${label} for ${row.label}`}
                                placeholder={
                                  data.fillQuestions.length === 1
                                    ? label
                                    : undefined
                                }
                                onChange={(e) =>
                                  setDraft(row.memberId, q.id, e.target.value)
                                }
                              />
                            )}
                          </div>
                        );
                      })}
                      {rowErrors[row.memberId] && (
                        <p className="text-xs text-destructive">
                          {rowErrors[row.memberId]}
                        </p>
                      )}
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {row.response
                    ? formatDate(new Date(row.response.submittedAt).toISOString())
                    : ""}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {view.otherResponses.length > 0 && filter !== "pending" && (
        <div className="pt-4">
          <h3 className="text-sm font-semibold">No longer in the group</h3>
          <p className="text-xs text-muted-foreground">
            Responses naming someone who isn&apos;t in the group now, or sent
            before each name could be picked only once.
          </p>
          <Table className="mt-2">
            <TableBody>
              {view.otherResponses.map(({ label, response }) => (
                <TableRow key={response.id} className="align-top">
                  <TableCell className="w-[220px] font-medium">{label}</TableCell>
                  <TableCell>
                    <ResponseAnswers response={response} />
                  </TableCell>
                  <TableCell className="w-[170px] text-sm text-muted-foreground">
                    {formatDate(new Date(response.submittedAt).toISOString())}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function ResponseAnswers({ response }: { response: ViewResponse }) {
  return (
    <div className="space-y-2">
      {response.answers.length === 0 ? (
        <span className="text-sm italic text-muted-foreground">
          No other answers
        </span>
      ) : (
        response.answers.map((a) => (
          <div key={a.questionId}>
            {response.answers.length > 1 && (
              <div className="text-xs text-muted-foreground">{a.title}</div>
            )}
            <div className="whitespace-pre-wrap text-sm">
              {formatChoiceAnswerForDisplay(a.value)}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
