"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  getFormById,
  saveQuestions,
  updateForm,
  updateFormSlug,
  publishDraftQuestions,
} from "@/actions/form-actions";
import { FormStatus, FormThemeMode, QuestionType } from "@prisma/client";
import {
  ArrowLeft,
  ChevronDown,
  DollarSign,
  Eye,
  Link2,
  Monitor,
  Moon,
  Palette,
  Plus,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { isOssEdition, OSS_PLAN_FEATURES } from "@/config/edition";
import { PLANS, SubscriptionPlan } from "@/config/subscriptions";
import {
  CURRENCIES,
  formatPaymentAmount,
  fromSmallestUnit,
  getCurrency,
  getMinDisplayAmount,
  toSmallestUnit,
} from "@/config/currencies";
import type { LogicRule } from "@/lib/types/logic";
import type { PaymentOption, PaymentSelectionMode } from "@/lib/types/payment";
import { DEFAULT_CLOSED_MESSAGE } from "@/lib/screen-format";
import {
  normalizeRedirectUrlInput,
  validateRedirectUrl,
} from "@/lib/url-validation";
import {
  contrastColor,
  FORM_SLUG_MAX_LENGTH,
  getPublicBaseUrl,
  normalizeFormSlugInput,
  validateFormSlug,
} from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

import type {
  AfterSubmitMode,
  Question,
  QuestionProperties,
} from "./components/types";
import {
  AFTER_SUBMIT_OPTIONS,
  QUESTION_TYPE_GROUPS,
  SCREEN_TYPES,
  FORM_COMPONENTS,
  getThankYouScreenIndex,
  normalizeQuestionsThankYouLast,
  createQuestionFromPalette,
  type PaletteItem,
} from "./components/constants";
import { SidebarQuestionItem } from "./components/sidebar-question-item";
import { QuestionEditor } from "./components/question-editor";
import {
  ImportFormDialog,
  mergeImportedQuestions,
} from "@/components/forms/import-form-dialog";

// ---------------------------------------------------------------------------
// Loading skeleton
// ---------------------------------------------------------------------------

function BuilderSkeleton() {
  return (
    <div className="flex h-screen flex-col">
      {/* Top bar skeleton */}
      <div className="flex h-14 items-center justify-between border-b px-4">
        <div className="flex items-center gap-3">
          <Skeleton className="size-8 rounded" />
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-24" />
        </div>
      </div>
      <div className="flex flex-1 overflow-hidden">
        {/* Left sidebar skeleton */}
        <div className="w-72 border-r p-4">
          <Skeleton className="mb-4 h-9 w-full" />
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-md" />
            ))}
          </div>
        </div>
        {/* Center panel skeleton */}
        <div className="flex-1 p-8">
          <div className="mx-auto max-w-2xl space-y-6">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Error state
// ---------------------------------------------------------------------------

function BuilderError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-4">
      <div className="text-center">
        <h2 className="text-lg font-semibold">Something went wrong</h2>
        <p className="mt-1 text-sm text-muted-foreground">{message}</p>
      </div>
      <Button onClick={onRetry} variant="outline">
        Try again
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main builder page
// ---------------------------------------------------------------------------

/** Formats a Date as a datetime-local input value in the user's time zone. */
function toDateTimeLocal(date: Date): string {
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export default function FormBuilderPage() {
  const params = useParams();
  const router = useRouter();
  const formId = params.formId as string;

  // State
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState("");
  const [formSlug, setFormSlug] = useState("");
  const [slugDraft, setSlugDraft] = useState("");
  const [slugError, setSlugError] = useState<string | null>(null);
  const [savingSlug, setSavingSlug] = useState(false);
  // datetime-local value ("YYYY-MM-DDTHH:mm" in local time), "" when unset
  const [closeDate, setCloseDate] = useState("");
  const [responseLimit, setResponseLimit] = useState("");
  // Last saved values, so blurring an unchanged field doesn't save again
  const savedCloseDateRef = useRef("");
  const savedResponseLimitRef = useRef("");
  const [closedMessage, setClosedMessage] = useState("");
  const savedClosedMessageRef = useRef("");
  const [afterSubmit, setAfterSubmit] = useState<AfterSubmitMode>("success");
  const [redirectUrl, setRedirectUrl] = useState("");
  const [redirectUrlError, setRedirectUrlError] = useState<string | null>(null);
  const savedRedirectUrlRef = useRef("");
  // Redirect saves run one after another, so blurring the URL field by
  // clicking "Success page" saves the URL before turning the redirect off.
  const redirectSaveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const [formStatus, setFormStatus] = useState<FormStatus>(FormStatus.DRAFT);
  const [formThemeMode, setFormThemeMode] = useState<FormThemeMode>(
    FormThemeMode.LIGHT,
  );
  const [formThemeColor, setFormThemeColor] = useState("#6366f1");
  const [formBgColor, setFormBgColor] = useState("#ffffff");
  const [displayMode, setDisplayMode] = useState<"conversational" | "classic">("conversational");
  const [showSettings, setShowSettings] = useState(false);
  const [notifyOnResponse, setNotifyOnResponse] = useState(true);
  const [collectIpAddress, setCollectIpAddress] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [oneResponsePerBrowser, setOneResponsePerBrowser] = useState(false);
  const [requireSignIn, setRequireSignIn] = useState(false);
  // Comma-separated in the input; saved as a list when the field loses focus.
  const [allowedDomains, setAllowedDomains] = useState("");
  const savedAllowedDomainsRef = useRef("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [autoResponderEnabled, setAutoResponderEnabled] = useState(false);
  const [autoResponderSubject, setAutoResponderSubject] = useState("");
  const [autoResponderMessage, setAutoResponderMessage] = useState("");
  const [paymentEnabled, setPaymentEnabled] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentCurrency, setPaymentCurrency] = useState("usd");
  const [paymentDescription, setPaymentDescription] = useState("");
  const [paymentOptions, setPaymentOptions] = useState<PaymentOption[]>([]);
  const [paymentSelectionMode, setPaymentSelectionMode] =
    useState<PaymentSelectionMode>("single");
  const [paymentMode, setPaymentMode] = useState<"simple" | "tiers">("simple");
  const [hasConnectAccount, setHasConnectAccount] = useState(false);
  const [hasPaidPlan, setHasPaidPlan] = useState(false);
  const [planId, setPlanId] = useState<SubscriptionPlan>(SubscriptionPlan.FREE);
  const planFeatures = isOssEdition()
    ? OSS_PLAN_FEATURES
    : PLANS[planId].features;
  const canUseWebhooks = planFeatures.webhooks;
  const canUseBranding = planFeatures.customBranding;
  const coreUnlocked = canUseBranding;
  const [isOwner, setIsOwner] = useState(true);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [titleEditing, setTitleEditing] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);

  // Refs
  const questionsRef = useRef<Question[]>(questions);
  questionsRef.current = questions;
  const savedSnapshotRef = useRef<string>("[]");

  // -----------------------------------------------------------------------
  // Data loading
  // -----------------------------------------------------------------------

  const loadForm = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const form = await getFormById(formId);
      if (!form) {
        setError("Form not found. It may have been deleted.");
        return;
      }
      setFormTitle(form.title);
      setFormSlug(form.slug);
      setSlugDraft(form.slug);
      setIsOwner(form.isOwner);
      setFormStatus(form.status);
      const loadedCloseDate = form.closeDate
        ? toDateTimeLocal(new Date(form.closeDate))
        : "";
      const loadedResponseLimit = form.responseLimit
        ? String(form.responseLimit)
        : "";
      setCloseDate(loadedCloseDate);
      setResponseLimit(loadedResponseLimit);
      savedCloseDateRef.current = loadedCloseDate;
      savedResponseLimitRef.current = loadedResponseLimit;
      setClosedMessage(form.closedMessage || "");
      savedClosedMessageRef.current = form.closedMessage || "";
      setRedirectUrl(form.redirectUrl || "");
      savedRedirectUrlRef.current = form.redirectUrl || "";
      setAfterSubmit(form.redirectUrl ? "redirect" : "success");
      setFormThemeMode(form.themeMode);
      setFormThemeColor(form.themeColor || "#6366f1");
      setFormBgColor(form.backgroundColor || "#ffffff");
      setDisplayMode((form.displayMode as "conversational" | "classic") || "conversational");
      setNotifyOnResponse(form.notifyOnResponse);
      setCollectIpAddress(form.collectIpAddress);
      setAnonymous(form.anonymous);
      setOneResponsePerBrowser(form.oneResponsePerBrowser);
      setRequireSignIn(form.requireSignIn);
      const loadedDomains = form.allowedEmailDomains.join(", ");
      setAllowedDomains(loadedDomains);
      savedAllowedDomainsRef.current = loadedDomains;
      setWebhookUrl(form.webhookUrl || "");
      setWebhookSecret(form.webhookSecret || "");
      setAutoResponderEnabled(form.autoResponderEnabled);
      setAutoResponderSubject(form.autoResponderSubject || "");
      setAutoResponderMessage(form.autoResponderMessage || "");
      setPaymentEnabled(form.paymentEnabled);
      setPaymentAmount(
        form.paymentAmount
          ? String(
              fromSmallestUnit(
                form.paymentAmount,
                form.paymentCurrency || "usd",
              ),
            )
          : "",
      );
      setPaymentCurrency(form.paymentCurrency);
      setPaymentDescription(form.paymentDescription || "");
      const loadedOptions = Array.isArray(form.paymentOptions)
        ? (form.paymentOptions as unknown as PaymentOption[])
        : [];
      setPaymentOptions(loadedOptions);
      setPaymentSelectionMode(
        (form.paymentSelectionMode as PaymentSelectionMode) || "single",
      );
      setPaymentMode(loadedOptions.length > 0 ? "tiers" : "simple");
      setHasConnectAccount(
        (form as any).user?.stripeConnectAccount?.onboardingCompleted ?? false,
      );
      setHasPaidPlan(
        (form as any).user?.subscription?.plan === "PRO" ||
          (form as any).user?.subscription?.plan === "BUSINESS",
      );
      setPlanId(
        ((form as any).user?.subscription?.plan as SubscriptionPlan) ||
          SubscriptionPlan.FREE,
      );

      // For published or closed forms with draft changes, load from draftQuestions
      const hasDraftQuestions =
        form.status !== "DRAFT" &&
        form.draftQuestions &&
        Array.isArray(form.draftQuestions);
      setHasDraft(!!hasDraftQuestions);

      const sourceQuestions = hasDraftQuestions
        ? (form.draftQuestions as any[])
        : form.questions;

      const loadedQuestions: Question[] = sourceQuestions.map((q: any) => ({
        id: q.id,
        type: q.type,
        title: q.title,
        description: q.description || undefined,
        required: q.required,
        properties: (q.properties as QuestionProperties) || {},
        logic: Array.isArray(q.logic)
          ? (q.logic as unknown as LogicRule[])
          : [],
      }));
      const normalized = normalizeQuestionsThankYouLast(loadedQuestions);
      setQuestions(normalized);
      savedSnapshotRef.current = JSON.stringify(normalized);
      if (loadedQuestions.length > 0) {
        setSelectedIndex(0);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load form");
    } finally {
      setLoading(false);
    }
  }, [formId]);

  useEffect(() => {
    loadForm();
  }, [loadForm]);

  // -----------------------------------------------------------------------
  // Unsaved changes detection
  // -----------------------------------------------------------------------

  const hasUnsavedChanges = useMemo(() => {
    return JSON.stringify(questions) !== savedSnapshotRef.current;
  }, [questions]);

  // Warn before leaving with unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // -----------------------------------------------------------------------
  // Explicit save
  // -----------------------------------------------------------------------

  const handleSave = useCallback(async () => {
    try {
      setSaving(true);
      const savedQuestions = await saveQuestions(
        formId,
        questionsRef.current.map((q) => ({
          id: q.id,
          type: q.type,
          title: q.title,
          description: q.description,
          required: q.required,
          properties: q.properties,
          logic: q.logic,
        })),
      );

      // Assign server-generated IDs to newly created questions
      setQuestions((prev) => {
        const updated = prev.map((q, i) => {
          const saved = savedQuestions.find((s) => s.order === i);
          if (saved && !q.id) return { ...q, id: saved.id };
          return q;
        });

        // Resolve temp IDs (__new_X__) in logic rules
        const resolved = updated.map((q) => ({
          ...q,
          logic: q.logic.map((rule) => {
            if (
              rule.action.type === "jump_to" &&
              rule.action.questionId.startsWith("__new_")
            ) {
              const match = rule.action.questionId.match(/^__new_(\d+)__$/);
              const idx = match ? parseInt(match[1], 10) : -1;
              const realId = updated[idx]?.id;
              if (realId) {
                return {
                  ...rule,
                  action: { type: "jump_to" as const, questionId: realId },
                };
              }
            }
            return rule;
          }),
        }));

        // Also resolve defaultDestination temp refs in properties
        const fullyResolved = resolved.map((q) => {
          const dest = q.properties.defaultDestination;
          if (
            dest?.type === "jump_to" &&
            dest.questionId?.startsWith("__new_")
          ) {
            const match = dest.questionId.match(/^__new_(\d+)__$/);
            const idx = match ? parseInt(match[1], 10) : -1;
            const realId = resolved[idx]?.id;
            if (realId) {
              return {
                ...q,
                properties: {
                  ...q.properties,
                  defaultDestination: {
                    type: "jump_to" as const,
                    questionId: realId,
                  },
                },
              };
            }
          }
          return q;
        });

        savedSnapshotRef.current = JSON.stringify(fullyResolved);
        return fullyResolved;
      });

      if (formStatus !== FormStatus.DRAFT) {
        setHasDraft(true);
      }
      toast.success("Changes saved");
    } catch {
      toast.error("Failed to save changes");
    } finally {
      setSaving(false);
    }
  }, [formId, formStatus]);

  // -----------------------------------------------------------------------
  // Question mutations
  // -----------------------------------------------------------------------

  const updateQuestion = useCallback(
    (index: number, updates: Partial<Question>) => {
      setQuestions((prev) => {
        const next = [...prev];
        const current = next[index];
        
        // If updating properties, merge them deeply to avoid losing data
        if (updates.properties !== undefined) {
          next[index] = {
            ...current,
            ...updates,
            properties: {
              ...current.properties,
              ...updates.properties,
            },
          };
        } else {
          next[index] = { ...current, ...updates };
        }
        
        return next;
      });
    },
    [],
  );

  const addQuestion = useCallback(
    (item: PaletteItem) => {
      const newQ = createQuestionFromPalette(item);
      const insertAt = getThankYouScreenIndex(questions);
      const insertIndex = insertAt >= 0 ? insertAt : questions.length;
      setQuestions((prev) => {
        const at = getThankYouScreenIndex(prev);
        const idx = at >= 0 ? at : prev.length;
        return [...prev.slice(0, idx), newQ, ...prev.slice(idx)];
      });
      setSelectedIndex(insertIndex);
    },
    [questions],
  );

  const deleteQuestion = useCallback(
    (index: number) => {
      setQuestions((prev) => {
        if (prev.length <= 1) return prev;
        const deleted = prev[index];
        if (deleted.type === QuestionType.THANK_YOU_SCREEN) return prev;

        const deletedId = deleted.id;
        const deletedTempRef = `__new_${index}__`;

        const filtered = prev.filter((_, i) => i !== index);

        // Clean up logic rules and defaultDestination referencing the deleted question
        return filtered.map((q) => {
          const cleanedLogic = q.logic.filter((rule) => {
            if (rule.action.type !== "jump_to") return true;
            return (
              rule.action.questionId !== deletedId &&
              rule.action.questionId !== deletedTempRef
            );
          });

          let cleanedProps = q.properties;
          const dest = q.properties.defaultDestination as
            | { type: string; questionId?: string }
            | undefined;
          if (
            dest?.type === "jump_to" &&
            (dest.questionId === deletedId ||
              dest.questionId === deletedTempRef)
          ) {
             
            const { defaultDestination, ...rest } = q.properties;
            cleanedProps = rest;
          }

          return { ...q, logic: cleanedLogic, properties: cleanedProps };
        });
      });
      setSelectedIndex((prev) => {
        if (prev >= questions.length - 1)
          return Math.max(0, questions.length - 2);
        if (index <= prev) return Math.max(0, prev - 1);
        return prev;
      });
    },
    [questions.length],
  );

  const duplicateQuestion = useCallback(
    (index: number) => {
      const source = questions[index];
      if (source?.type === QuestionType.THANK_YOU_SCREEN) return;
      const insertAt = getThankYouScreenIndex(questions);
      const newIndex = insertAt >= 0 ? insertAt : questions.length;
      setQuestions((prev) => {
        const src = prev[index];
        if (src.type === QuestionType.THANK_YOU_SCREEN) return prev;
        const copy: Question = {
          type: src.type,
          title: `${src.title} (copy)`,
          description: src.description,
          required: src.required,
          properties: { ...src.properties },
          logic: src.logic.map((r) => ({ ...r, id: crypto.randomUUID() })),
        };
        const at = getThankYouScreenIndex(prev);
        const idx = at >= 0 ? at : prev.length;
        return [...prev.slice(0, idx), copy, ...prev.slice(idx)];
      });
      setSelectedIndex(newIndex);
    },
    [questions],
  );

  const moveQuestion = useCallback(
    (fromIndex: number, direction: "up" | "down") => {
      setQuestions((prev) => {
        const thankYouIdx = getThankYouScreenIndex(prev);
        const from = prev[fromIndex];
        if (from.type === QuestionType.THANK_YOU_SCREEN) return prev; // thank you cannot move
        const toIndex = direction === "up" ? fromIndex - 1 : fromIndex + 1;
        if (toIndex < 0 || toIndex >= prev.length) return prev;
        if (thankYouIdx >= 0 && toIndex === thankYouIdx) return prev; // cannot move into thank-you position
        const next = [...prev];
        [next[fromIndex], next[toIndex]] = [next[toIndex], next[fromIndex]];
        return next;
      });
      const toIndex = direction === "up" ? fromIndex - 1 : fromIndex + 1;
      setSelectedIndex(toIndex);
    },
    [],
  );

  const insertComponent = useCallback(
    (componentId: string) => {
      const component = FORM_COMPONENTS.find((c) => c.id === componentId);
      if (!component) return;

      const newQuestions: Question[] = component.fields.map((field) => ({
        type: field.type,
        title: field.title,
        description: field.description,
        required: field.required,
        properties: field.properties,
        logic: [],
      }));

      const insertAt = getThankYouScreenIndex(questions);
      const insertIndex = insertAt >= 0 ? insertAt : questions.length;
      setQuestions((prev) => {
        const at = getThankYouScreenIndex(prev);
        const idx = at >= 0 ? at : prev.length;
        return [...prev.slice(0, idx), ...newQuestions, ...prev.slice(idx)];
      });
      setSelectedIndex(insertIndex);
      toast.success(`Added ${component.name} (${component.fields.length} fields)`);
    },
    [questions],
  );

  // -----------------------------------------------------------------------
  // Form-level actions
  // -----------------------------------------------------------------------

  const handleTitleSave = useCallback(async () => {
    setTitleEditing(false);
    try {
      await updateForm(formId, { title: formTitle });
    } catch {
      toast.error("Failed to update title");
    }
  }, [formId, formTitle]);

  const handleSlugSave = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const invalid = validateFormSlug(slugDraft);
      if (invalid) {
        setSlugError(invalid);
        return;
      }
      setSavingSlug(true);
      try {
        const result = await updateFormSlug(formId, slugDraft);
        if ("error" in result) {
          setSlugError(result.error);
          return;
        }
        setFormSlug(result.slug);
        setSlugDraft(result.slug);
        setSlugError(null);
        toast.success("Form URL updated");
      } catch {
        setSlugError("Failed to update the form URL");
      } finally {
        setSavingSlug(false);
      }
    },
    [formId, slugDraft],
  );

  const handlePublishToggle = useCallback(async () => {
    const newStatus =
      formStatus === FormStatus.PUBLISHED
        ? FormStatus.DRAFT
        : FormStatus.PUBLISHED;

    try {
      setPublishing(true);
      if (formStatus === FormStatus.PUBLISHED && hasDraft) {
        // Publishing draft changes on an already-published form
        await handleSave();
        await publishDraftQuestions(formId);
        setHasDraft(false);
        toast.success("Changes published");
      } else if (newStatus === FormStatus.PUBLISHED) {
        // First-time publish: save questions directly then set status
        await handleSave();
        await updateForm(formId, { status: newStatus });
        setFormStatus(newStatus);
        toast.success("Form published successfully");
      } else {
        // Unpublish
        await updateForm(formId, { status: newStatus });
        setFormStatus(newStatus);
        toast.success("Form unpublished");
      }
    } catch {
      toast.error("Failed to update form status");
    } finally {
      setPublishing(false);
    }
  }, [formId, formStatus, handleSave, hasDraft]);

  const saveCloseDate = useCallback(
    async (value: string) => {
      if (value === savedCloseDateRef.current) return;
      try {
        await updateForm(formId, { closeDate: value ? new Date(value) : null });
        savedCloseDateRef.current = value;
        toast.success(value ? "Close date saved" : "Close date removed");
      } catch {
        toast.error("Failed to update close date");
      }
    },
    [formId],
  );

  const saveResponseLimit = useCallback(
    async (value: string) => {
      const trimmed = value.trim();
      if (trimmed === savedResponseLimitRef.current) return;
      const limit = trimmed ? Number(trimmed) : null;
      if (limit !== null && (!Number.isInteger(limit) || limit < 1)) {
        toast.error("Response limit must be a whole number of 1 or more");
        return;
      }
      try {
        await updateForm(formId, { responseLimit: limit });
        savedResponseLimitRef.current = trimmed;
        toast.success(limit ? "Response limit saved" : "Response limit removed");
      } catch {
        toast.error("Failed to update response limit");
      }
    },
    [formId],
  );

  const saveClosedMessage = useCallback(
    async (value: string) => {
      const trimmed = value.trim();
      if (trimmed === savedClosedMessageRef.current) return;
      try {
        await updateForm(formId, { closedMessage: trimmed });
        savedClosedMessageRef.current = trimmed;
        toast.success(trimmed ? "Closed message saved" : "Closed message reset");
      } catch {
        toast.error("Failed to update closed message");
      }
    },
    [formId],
  );

  // Saves the redirect URL; "" turns the redirect off. Resolves to false
  // when the URL is invalid or the save fails.
  const saveRedirectUrl = useCallback(
    (value: string, { quiet = false } = {}): Promise<boolean> => {
      const save = async () => {
        if (value) {
          const { valid, error } = validateRedirectUrl(value);
          if (!valid) {
            setRedirectUrlError(error ?? "Enter a valid URL");
            return false;
          }
        }
        setRedirectUrlError(null);
        if (value === savedRedirectUrlRef.current) return true;
        try {
          await updateForm(formId, { redirectUrl: value });
          savedRedirectUrlRef.current = value;
          if (!quiet) {
            toast.success(value ? "Redirect URL saved" : "Redirect turned off");
          }
          return true;
        } catch {
          toast.error("Failed to update redirect URL");
          return false;
        }
      };
      const run = redirectSaveQueueRef.current.then(save);
      redirectSaveQueueRef.current = run;
      return run;
    },
    [formId],
  );

  const handleAfterSubmitChange = useCallback(
    async (mode: AfterSubmitMode) => {
      setAfterSubmit(mode);
      if (mode === "success") {
        // The typed URL stays in the field, so switching back restores it.
        if (await saveRedirectUrl("", { quiet: true })) {
          setRedirectUrlError(null);
          toast.success("Respondents will see the success page");
        }
      } else if (redirectUrl && validateRedirectUrl(redirectUrl).valid) {
        if (await saveRedirectUrl(redirectUrl, { quiet: true })) {
          toast.success("Respondents will be redirected");
        }
      }
    },
    [redirectUrl, saveRedirectUrl],
  );

  // Closing keeps the form's questions and drafts as they are; reopening
  // puts the same live version back.
  const handleCloseToggle = useCallback(async () => {
    const closing = formStatus === FormStatus.PUBLISHED;
    const newStatus = closing ? FormStatus.CLOSED : FormStatus.PUBLISHED;
    try {
      setPublishing(true);
      await updateForm(formId, { status: newStatus });
      setFormStatus(newStatus);
      toast.success(closing ? "Form closed" : "Form reopened");
    } catch {
      toast.error(closing ? "Failed to close form" : "Failed to reopen form");
    } finally {
      setPublishing(false);
    }
  }, [formId, formStatus]);

  // -----------------------------------------------------------------------
  // Compute display numbers (excluding screens)
  // -----------------------------------------------------------------------

  const questionNumbers: number[] = [];
  let counter = 0;
  for (const q of questions) {
    if (SCREEN_TYPES.includes(q.type)) {
      questionNumbers.push(0);
    } else {
      counter++;
      questionNumbers.push(counter);
    }
  }

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------

  if (loading) return <BuilderSkeleton />;
  if (error) return <BuilderError message={error} onRetry={loadForm} />;

  const selectedQuestion = questions[selectedIndex];

  return (
    <div className="flex h-screen flex-col">
      {/* ============================================================== */}
      {/* Top bar                                                         */}
      {/* ============================================================== */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b bg-background px-4">
        {/* Left section */}
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={() => router.push("/dashboard")}
            title="Back to dashboard"
          >
            <ArrowLeft className="size-4" />
          </Button>

          {titleEditing ? (
            <Input
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              onBlur={handleTitleSave}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleTitleSave();
                if (e.key === "Escape") {
                  setTitleEditing(false);
                }
              }}
              className="h-8 w-64 text-sm font-semibold"
              autoFocus
            />
          ) : (
            <button
              onClick={() => setTitleEditing(true)}
              className="max-w-[300px] truncate rounded px-2 py-1 text-sm font-semibold hover:bg-muted"
              title="Click to edit title"
            >
              {formTitle || "Untitled Form"}
            </button>
          )}

          <Badge
            variant={
              formStatus === FormStatus.PUBLISHED
                ? "default"
                : formStatus === FormStatus.CLOSED
                  ? "destructive"
                  : "secondary"
            }
          >
            {formStatus.charAt(0) + formStatus.slice(1).toLowerCase()}
          </Badge>

          {hasUnsavedChanges && !saving && (
            <span className="text-xs font-medium text-amber-600">
              Unsaved changes
            </span>
          )}
          {!hasUnsavedChanges && hasDraft && !saving && (
            <span className="text-xs font-medium text-blue-600">
              Unpublished changes
            </span>
          )}
          {saving && (
            <span className="text-xs text-muted-foreground">Saving...</span>
          )}
        </div>

        {/* Right section */}
        <div className="flex items-center gap-2">
          <ImportFormDialog
            onImport={(imported, title) => {
              setQuestions(mergeImportedQuestions(questions, imported));
              if (title && (!formTitle || formTitle === "Untitled Form")) {
                setFormTitle(title);
                updateForm(formId, { title }).catch(() => {});
              }
              setSelectedIndex(0);
            }}
          />
          <Button
            variant={showSettings ? "default" : "outline"}
            size="sm"
            onClick={() => setShowSettings(!showSettings)}
            title="Form settings"
          >
            <Settings className="mr-1.5 size-4" />
            Settings
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleSave}
            disabled={saving || !hasUnsavedChanges}
          >
            {saving ? (
              "Saving..."
            ) : (
              <>
                {hasUnsavedChanges && (
                  <span className="mr-1.5 inline-block size-2 rounded-full bg-amber-500" />
                )}
                Save
              </>
            )}
          </Button>

          <Button
            variant="outline"
            size="sm"
            disabled={!formSlug}
            onClick={async () => {
              if (hasUnsavedChanges) {
                await handleSave();
              }
              window.open(`/f/${formSlug}?preview=true`, "_blank", "noopener,noreferrer");
            }}
          >
            <Eye className="mr-1.5 size-4" />
            Preview
          </Button>

          {formStatus === FormStatus.PUBLISHED && hasDraft && (
            <Button
              size="sm"
              onClick={handlePublishToggle}
              disabled={publishing}
            >
              {publishing ? "Publishing..." : "Publish Changes"}
            </Button>
          )}

          {formStatus === FormStatus.PUBLISHED && (
            <Button
              size="sm"
              variant="outline"
              onClick={handleCloseToggle}
              disabled={publishing}
            >
              Close form
            </Button>
          )}

          {formStatus === FormStatus.CLOSED && (
            <Button
              size="sm"
              onClick={handleCloseToggle}
              disabled={publishing}
            >
              Reopen
            </Button>
          )}

          {formStatus !== FormStatus.DRAFT ? (
            <Button
              size="sm"
              onClick={async () => {
                try {
                  setPublishing(true);
                  await updateForm(formId, { status: FormStatus.DRAFT });
                  setFormStatus(FormStatus.DRAFT);
                  setHasDraft(false);
                  toast.success("Form unpublished");
                } catch {
                  toast.error("Failed to unpublish form");
                } finally {
                  setPublishing(false);
                }
              }}
              disabled={publishing}
              variant="outline"
            >
              Unpublish
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={handlePublishToggle}
              disabled={publishing}
            >
              {publishing ? "Saving..." : "Publish"}
            </Button>
          )}
        </div>
      </div>

      {/* ============================================================== */}
      {/* Body: Sidebar + Editor                                          */}
      {/* ============================================================== */}
      <div className="flex flex-1 overflow-hidden">
        {/* -------------------------------------------------------------- */}
        {/* Left sidebar                                                    */}
        {/* -------------------------------------------------------------- */}
        <div className="flex w-72 shrink-0 flex-col border-r bg-muted/30">
          <div className="flex items-center justify-between px-4 pb-2 pt-4">
            <h3 className="text-sm font-semibold text-muted-foreground">
              Questions ({questions.length})
            </h3>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-8">
                  <Plus className="mr-1 size-3.5" />
                  Add
                  <ChevronDown className="ml-1 size-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-[70vh] w-56 overflow-y-auto">
                <DropdownMenuLabel>Components</DropdownMenuLabel>
                {FORM_COMPONENTS.map((component) => (
                  <DropdownMenuItem
                    key={component.id}
                    onClick={() => insertComponent(component.id)}
                  >
                    <span className="mr-2 text-xs text-muted-foreground">{component.fields.length}x</span>
                    {component.name}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                {QUESTION_TYPE_GROUPS.map((group, gi) => (
                  <div key={group.label}>
                    {gi > 0 && <DropdownMenuSeparator />}
                    <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
                    {group.items.map((item) => {
                      const TypeIcon = item.icon;
                      return (
                        <DropdownMenuItem
                          key={item.id}
                          onClick={() => addQuestion(item)}
                        >
                          <TypeIcon className="mr-2 size-4 text-muted-foreground" />
                          {item.label}
                        </DropdownMenuItem>
                      );
                    })}
                  </div>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <Separator />

          <ScrollArea className="flex-1">
            <div className="space-y-1 p-2">
              {questions.map((q, i) => {
                const thankYouIdx = getThankYouScreenIndex(questions);
                const isThankYou = q.type === QuestionType.THANK_YOU_SCREEN;
                const isAboveThankYou =
                  thankYouIdx >= 0 && i === thankYouIdx - 1;
                return (
                  <SidebarQuestionItem
                    key={`${q.id || "new"}-${i}`}
                    question={q}
                    index={questionNumbers[i]}
                    isSelected={selectedIndex === i}
                    isFirst={i === 0}
                    isLast={i === questions.length - 1}
                    totalCount={questions.length}
                    onClick={() => setSelectedIndex(i)}
                    onMoveUp={() => moveQuestion(i, "up")}
                    onMoveDown={() => moveQuestion(i, "down")}
                    onDuplicate={() => duplicateQuestion(i)}
                    onDelete={() => deleteQuestion(i)}
                    canMoveUp={!isThankYou}
                    canMoveDown={!isThankYou && !isAboveThankYou}
                    canDuplicate={!isThankYou}
                    canDelete={!isThankYou}
                  />
                );
              })}
            </div>
          </ScrollArea>
        </div>

        {/* -------------------------------------------------------------- */}
        {/* Center editor panel                                             */}
        {/* -------------------------------------------------------------- */}
        <ScrollArea className="flex-1">
          <div className="p-8">
            {selectedQuestion ? (
              <QuestionEditor
                question={selectedQuestion}
                questionIndex={questionNumbers[selectedIndex]}
                allQuestions={questions}
                onUpdate={(updates) => updateQuestion(selectedIndex, updates)}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-4 py-20 text-center">
                <div className="rounded-full bg-muted p-4">
                  <Plus className="size-8 text-muted-foreground" />
                </div>
                <div>
                  <h3 className="font-semibold">No questions yet</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Add your first question to get started
                  </p>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button>
                      <Plus className="mr-1.5 size-4" />
                      Add Question
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="max-h-[70vh] w-56 overflow-y-auto">
                    <DropdownMenuLabel>Components</DropdownMenuLabel>
                    {FORM_COMPONENTS.map((component) => (
                      <DropdownMenuItem
                        key={component.id}
                        onClick={() => insertComponent(component.id)}
                      >
                        <span className="mr-2 text-xs text-muted-foreground">{component.fields.length}x</span>
                        {component.name}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                    {QUESTION_TYPE_GROUPS.map((group, gi) => (
                      <div key={group.label}>
                        {gi > 0 && <DropdownMenuSeparator />}
                        <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
                        {group.items.map((item) => {
                          const TypeIcon = item.icon;
                          return (
                            <DropdownMenuItem
                              key={item.id}
                              onClick={() => addQuestion(item)}
                            >
                              <TypeIcon className="mr-2 size-4 text-muted-foreground" />
                              {item.label}
                            </DropdownMenuItem>
                          );
                        })}
                      </div>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </div>
        </ScrollArea>

        {/* -------------------------------------------------------------- */}
        {/* Right sidebar: Form Settings                                    */}
        {/* -------------------------------------------------------------- */}
        {showSettings && (
          <div className="w-80 shrink-0 overflow-y-auto border-l bg-muted/30 p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Form Settings</h3>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                onClick={() => setShowSettings(false)}
              >
                <X className="size-4" />
              </Button>
            </div>

            <Separator className="my-4" />

            {/* Theme Mode */}
            <div className="space-y-3">
              <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Form Theme
              </Label>
              <div className="flex gap-1.5">
                {[
                  { mode: FormThemeMode.LIGHT, icon: Sun, label: "Light" },
                  { mode: FormThemeMode.DARK, icon: Moon, label: "Dark" },
                  {
                    mode: FormThemeMode.SYSTEM,
                    icon: Monitor,
                    label: "System",
                  },
                ].map(({ mode, icon: Icon, label }) => (
                  <button
                    key={mode}
                    onClick={async () => {
                      setFormThemeMode(mode);
                      try {
                        await updateForm(formId, { themeMode: mode });
                        toast.success(`Theme set to ${label}`);
                      } catch {
                        toast.error("Failed to update theme");
                      }
                    }}
                    className={`flex flex-1 flex-col items-center gap-1.5 rounded-lg border-2 px-3 py-2.5 text-xs font-medium transition-colors ${
                      formThemeMode === mode
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-transparent bg-background hover:border-muted-foreground/20"
                    }`}
                  >
                    <Icon className="size-4" />
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Controls the theme when respondents fill out your form.
              </p>
            </div>

            <Separator className="my-4" />

            {/* Template Themes */}
            <div className="space-y-3">
              <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <Palette className="mr-1 inline size-3" />
                Design Template
              </Label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { name: "Clean", color: "#6366f1", bg: "#ffffff" },
                  { name: "Ocean", color: "#0891b2", bg: "#f0fdfa" },
                  { name: "Forest", color: "#059669", bg: "#ecfdf5" },
                  { name: "Sunset", color: "#ea580c", bg: "#fff7ed" },
                  { name: "Purple", color: "#9333ea", bg: "#faf5ff" },
                  { name: "Pink", color: "#ec4899", bg: "#fdf2f8" },
                  { name: "Night", color: "#3b82f6", bg: "#0f172a" },
                  { name: "Dark", color: "#10b981", bg: "#111827" },
                  { name: "Slate", color: "#475569", bg: "#f8fafc" },
                  { name: "Warm", color: "#dc2626", bg: "#fef2f2" },
                  { name: "Cool", color: "#0284c7", bg: "#f0f9ff" },
                  { name: "Bold", color: "#db2777", bg: "#1e293b" },
                ].map((theme) => {
                  const isActive =
                    formThemeColor === theme.color && formBgColor === theme.bg;
                  return (
                    <button
                      key={theme.name}
                      onClick={async () => {
                        const bgIsDark = contrastColor(theme.bg) === "white";
                        const mode = bgIsDark
                          ? FormThemeMode.DARK
                          : FormThemeMode.LIGHT;
                        setFormThemeColor(theme.color);
                        setFormBgColor(theme.bg);
                        setFormThemeMode(mode);
                        try {
                          await updateForm(formId, {
                            themeColor: theme.color,
                            backgroundColor: theme.bg,
                            themeMode: mode,
                          });
                          toast.success(`Applied "${theme.name}" theme`);
                        } catch {
                          toast.error("Failed to apply theme");
                        }
                      }}
                      className={`flex flex-col items-center gap-1 rounded-lg border-2 p-2 transition-colors ${
                        isActive
                          ? "border-primary bg-primary/5"
                          : "border-transparent hover:border-muted-foreground/20"
                      }`}
                    >
                      <div
                        className="flex h-8 w-full items-center justify-center rounded"
                        style={{ backgroundColor: theme.bg }}
                      >
                        <div
                          className="size-4 rounded-full"
                          style={{ backgroundColor: theme.color }}
                        />
                      </div>
                      <span className="text-[10px] font-medium">
                        {theme.name}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Custom color pickers */}
              <div className="flex gap-3 pt-1">
                <div className="flex-1">
                  <label className="mb-1 block text-[10px] text-muted-foreground">
                    Accent
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={formThemeColor}
                      onChange={(e) => setFormThemeColor(e.target.value)}
                      onBlur={async () => {
                        try {
                          await updateForm(formId, {
                            themeColor: formThemeColor,
                          });
                        } catch {
                          toast.error("Failed to save color");
                        }
                      }}
                      className="size-7 cursor-pointer rounded border-0"
                    />
                    <span className="text-xs text-muted-foreground">
                      {formThemeColor}
                    </span>
                  </div>
                </div>
                <div className="flex-1">
                  <label className="mb-1 block text-[10px] text-muted-foreground">
                    Background
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={formBgColor}
                      onChange={(e) => setFormBgColor(e.target.value)}
                      onBlur={async () => {
                        try {
                          await updateForm(formId, {
                            backgroundColor: formBgColor,
                          });
                        } catch {
                          toast.error("Failed to save color");
                        }
                      }}
                      className="size-7 cursor-pointer rounded border-0"
                    />
                    <span className="text-xs text-muted-foreground">
                      {formBgColor}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <Separator className="my-4" />

            {/* Display Mode */}
            <div className="space-y-3">
              <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Form Display Mode
              </Label>
              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    setDisplayMode("conversational");
                    try {
                      await updateForm(formId, { displayMode: "conversational" });
                      toast.success("Display mode set to Conversational");
                    } catch {
                      toast.error("Failed to update display mode");
                    }
                  }}
                  className={`flex-1 rounded-lg border-2 px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                    displayMode === "conversational"
                      ? "border-primary bg-primary/5 text-primary"
                      : "border-transparent bg-background hover:border-muted-foreground/20"
                  }`}
                >
                  <div className="font-semibold">Conversational</div>
                  <div className="mt-0.5 text-[10px] text-muted-foreground">One question at a time</div>
                </button>
                <button
                  onClick={async () => {
                    setDisplayMode("classic");
                    try {
                      await updateForm(formId, { displayMode: "classic" });
                      toast.success("Display mode set to Classic");
                    } catch {
                      toast.error("Failed to update display mode");
                    }
                  }}
                  className={`flex-1 rounded-lg border-2 px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                    displayMode === "classic"
                      ? "border-primary bg-primary/5 text-primary"
                      : "border-transparent bg-background hover:border-muted-foreground/20"
                  }`}
                >
                  <div className="font-semibold">Classic</div>
                  <div className="mt-0.5 text-[10px] text-muted-foreground">All questions on one page</div>
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Choose how respondents view and fill out your form.
              </p>
            </div>

            <Separator className="my-4" />

            {/* Closing */}
            <div className="space-y-3">
              <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Closing
              </Label>
              <div className="space-y-1.5">
                <Label htmlFor="close-date" className="text-sm">
                  Close date
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="close-date"
                    type="datetime-local"
                    value={closeDate}
                    onChange={(e) => setCloseDate(e.target.value)}
                    onBlur={() => saveCloseDate(closeDate)}
                    className="h-9 min-w-0 flex-1 text-sm"
                  />
                  {closeDate && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-9 shrink-0"
                      aria-label="Remove close date"
                      onClick={() => {
                        setCloseDate("");
                        saveCloseDate("");
                      }}
                    >
                      <X className="size-4" />
                    </Button>
                  )}
                </div>
                {closeDate && new Date(closeDate) < new Date() ? (
                  <p className="text-xs text-amber-600 dark:text-amber-500">
                    This date has passed, so the form is closed.
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    The form closes automatically at this time.
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="response-limit" className="text-sm">
                  Response limit
                </Label>
                <Input
                  id="response-limit"
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  placeholder="No limit"
                  value={responseLimit}
                  onChange={(e) => setResponseLimit(e.target.value)}
                  onBlur={() => saveResponseLimit(responseLimit)}
                  className="h-9 text-sm"
                />
                <p className="text-xs text-muted-foreground">
                  The form closes once it has this many responses.
                </p>
              </div>
              {isOwner && (
                <div className="space-y-1.5">
                  <Label htmlFor="closed-message" className="text-sm">
                    Closed message
                  </Label>
                  <Textarea
                    id="closed-message"
                    value={closedMessage}
                    onChange={(e) => setClosedMessage(e.target.value)}
                    onBlur={() => saveClosedMessage(closedMessage)}
                    placeholder={DEFAULT_CLOSED_MESSAGE}
                    rows={3}
                    className="text-sm"
                  />
                  <p className="text-xs text-muted-foreground">
                    Shown to visitors once the form is closed. Blank lines
                    start new paragraphs; **bold** and *italics* work.
                  </p>
                </div>
              )}
            </div>

            <Separator className="my-4" />

            {!isOwner ? (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                Only the form owner and team admins can change the form URL,
                what happens after submission, notifications, privacy,
                webhooks, auto-responder and payment settings.
              </p>
            ) : (
              <>
            {/* After submission */}
            <div className="space-y-3">
              <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                After submission
              </Label>
              <div className="flex gap-2">
                {AFTER_SUBMIT_OPTIONS.map(({ mode, title, hint }) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={afterSubmit === mode}
                    onClick={() => {
                      if (afterSubmit !== mode) handleAfterSubmitChange(mode);
                    }}
                    className={`flex-1 rounded-lg border-2 px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      afterSubmit === mode
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-transparent bg-background hover:border-muted-foreground/20"
                    }`}
                  >
                    <div className="font-semibold">{title}</div>
                    <div className="mt-0.5 text-[10px] text-muted-foreground">
                      {hint}
                    </div>
                  </button>
                ))}
              </div>
              {afterSubmit === "redirect" && (
                <div className="space-y-1.5">
                  <Label htmlFor="redirect-url" className="text-sm">
                    Redirect URL
                  </Label>
                  <Input
                    id="redirect-url"
                    type="url"
                    inputMode="url"
                    placeholder="https://example.com/thanks"
                    value={redirectUrl}
                    onChange={(e) => {
                      setRedirectUrl(e.target.value);
                      setRedirectUrlError(null);
                    }}
                    onBlur={() => {
                      const normalized = normalizeRedirectUrlInput(redirectUrl);
                      setRedirectUrl(normalized);
                      saveRedirectUrl(normalized);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    aria-invalid={Boolean(redirectUrlError)}
                    spellCheck={false}
                    autoComplete="off"
                    className="h-9 text-sm"
                  />
                  {redirectUrlError ? (
                    <p className="text-xs text-destructive">
                      {redirectUrlError}
                    </p>
                  ) : !redirectUrl ? (
                    <p className="text-xs text-amber-600 dark:text-amber-500">
                      Respondents see the success page until you add a URL.
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Respondents see the thank-you screen, then go to this
                      page a few seconds later.
                    </p>
                  )}
                </div>
              )}
            </div>

            <Separator className="my-4" />

            {/* Form URL */}
            <div className="space-y-3">
              <Label
                htmlFor="form-slug"
                className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
              >
                <Link2 className="mr-1 inline size-3" />
                Form URL
              </Label>
              <form
                className="flex gap-2"
                onSubmit={handleSlugSave}
              >
                <div className="flex h-9 min-w-0 flex-1 items-center rounded-md border bg-background pl-2 text-sm focus-within:ring-1 focus-within:ring-ring">
                  <span className="shrink-0 text-muted-foreground">/f/</span>
                  <input
                    id="form-slug"
                    value={slugDraft}
                    onChange={(e) => {
                      setSlugDraft(normalizeFormSlugInput(e.target.value));
                      setSlugError(null);
                    }}
                    placeholder="my-form"
                    maxLength={FORM_SLUG_MAX_LENGTH}
                    spellCheck={false}
                    autoComplete="off"
                    className="h-full min-w-0 flex-1 bg-transparent pr-2 outline-none"
                  />
                </div>
                <Button
                  type="submit"
                  size="sm"
                  className="h-9"
                  disabled={savingSlug || slugDraft === formSlug}
                >
                  {savingSlug ? "Saving…" : "Save"}
                </Button>
              </form>
              {slugError ? (
                <p className="text-xs text-destructive">{slugError}</p>
              ) : (
                <p className="break-all text-xs text-muted-foreground">
                  {getPublicBaseUrl()}/f/{slugDraft || formSlug}
                </p>
              )}
              {formStatus !== FormStatus.DRAFT && (
                <p className="text-xs text-amber-600 dark:text-amber-500">
                  Changing the URL of a published form breaks existing links,
                  QR codes and embeds.
                </p>
              )}
            </div>

            <Separator className="my-4" />

            {/* Notifications */}
            <div className="space-y-3">
              <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Notifications
              </Label>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Email notifications</p>
                  <p className="text-xs text-muted-foreground">
                    Get emailed on new responses
                  </p>
                </div>
                <Switch
                  checked={notifyOnResponse}
                  onCheckedChange={async (checked) => {
                    setNotifyOnResponse(checked);
                    await updateForm(formId, { notifyOnResponse: checked });
                  }}
                />
              </div>
            </div>

            <Separator className="my-4" />

            {/* Privacy */}
            <div className="space-y-3">
              <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Privacy
              </Label>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">Anonymous responses</p>
                  <p className="text-xs text-muted-foreground">
                    Don&apos;t store respondents&apos; IP address, browser or
                    referring page, and don&apos;t load Google Tag Manager.
                    Submission times are still recorded.
                  </p>
                </div>
                <Switch
                  checked={anonymous}
                  onCheckedChange={async (checked) => {
                    const previousCollectIp = collectIpAddress;
                    setAnonymous(checked);
                    if (checked) setCollectIpAddress(false);
                    try {
                      await updateForm(formId, { anonymous: checked });
                    } catch {
                      setAnonymous(!checked);
                      setCollectIpAddress(previousCollectIp);
                      toast.error("Failed to update anonymous responses");
                    }
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">Collect IP addresses</p>
                  <p className="text-xs text-muted-foreground">
                    Collect and store submitter IP addresses for analytics,
                    fraud prevention, and geographic insights. Helps identify
                    submission patterns and improve security.
                  </p>
                </div>
                <Switch
                  checked={collectIpAddress}
                  disabled={anonymous}
                  onCheckedChange={async (checked) => {
                    setCollectIpAddress(checked);
                    try {
                      await updateForm(formId, { collectIpAddress: checked });
                    } catch {
                      setCollectIpAddress(!checked);
                      toast.error("Failed to update IP address collection");
                    }
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">Require sign-in</p>
                  <p className="text-xs text-muted-foreground">
                    Respondents sign in with Google before they see the form.
                    Their email is stored with their response, unless
                    responses are anonymous.
                  </p>
                </div>
                <Switch
                  checked={requireSignIn}
                  onCheckedChange={async (checked) => {
                    setRequireSignIn(checked);
                    try {
                      await updateForm(formId, { requireSignIn: checked });
                    } catch {
                      setRequireSignIn(!checked);
                      toast.error("Failed to update sign-in requirement");
                    }
                  }}
                />
              </div>
              {requireSignIn && (
                <div className="space-y-1.5">
                  <p className="text-sm font-medium">Allowed email domains</p>
                  <Input
                    value={allowedDomains}
                    placeholder="bornwest.com"
                    onChange={(e) => setAllowedDomains(e.target.value)}
                    onBlur={async () => {
                      if (allowedDomains === savedAllowedDomainsRef.current) {
                        return;
                      }
                      try {
                        const updated = await updateForm(formId, {
                          allowedEmailDomains: allowedDomains.split(","),
                        });
                        const saved = updated.allowedEmailDomains.join(", ");
                        setAllowedDomains(saved);
                        savedAllowedDomainsRef.current = saved;
                      } catch {
                        setAllowedDomains(savedAllowedDomainsRef.current);
                        toast.error(
                          "Couldn't save the domains. Separate them with commas, e.g. bornwest.com, example.org",
                        );
                      }
                    }}
                  />
                  <p className="text-xs text-muted-foreground">
                    Only emails at these domains can respond. Separate them
                    with commas. Leave empty to let any account respond.
                  </p>
                </div>
              )}
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">
                    {requireSignIn
                      ? "One response per person"
                      : "One response per browser"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {requireSignIn ? (
                      <>
                        After submitting, a respondent sees &ldquo;You&apos;ve
                        already responded&rdquo; instead of the form, on any
                        browser. Works with anonymous responses: we record
                        that they responded, not which response is theirs.
                      </>
                    ) : (
                      <>
                        After submitting, a browser sees &ldquo;You&apos;ve
                        already responded&rdquo; instead of the form. A light
                        check: a private window or another browser gets past
                        it. Stores no identifier, so it works with anonymous
                        responses.
                      </>
                    )}
                  </p>
                </div>
                <Switch
                  checked={oneResponsePerBrowser}
                  onCheckedChange={async (checked) => {
                    setOneResponsePerBrowser(checked);
                    try {
                      await updateForm(formId, {
                        oneResponsePerBrowser: checked,
                      });
                    } catch {
                      setOneResponsePerBrowser(!checked);
                      toast.error("Failed to update one response per browser");
                    }
                  }}
                />
              </div>
            </div>

            <Separator className="my-4" />

            {/* Webhooks */}
            <div className="space-y-3">
              <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Webhook
              </Label>
              {!canUseWebhooks ? (
                <div className="rounded-lg border border-dashed p-4 text-center">
                  <p className="text-sm text-muted-foreground">
                    Webhooks require a Starter plan or higher.
                  </p>
                  <Link
                    href="/dashboard/billing"
                    className="mt-1 inline-block text-sm font-medium text-primary hover:underline"
                  >
                    Upgrade &rarr;
                  </Link>
                </div>
              ) : (
                <>
              <div className="space-y-2">
                <Label className="text-xs">Webhook URL</Label>
                <Input
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://example.com/webhook"
                  className="h-8 text-xs"
                  onBlur={async () => {
                    try {
                      await updateForm(formId, { webhookUrl: webhookUrl || undefined });
                    } catch (error) {
                      toast.error(
                        error instanceof Error
                          ? error.message
                          : "Failed to save webhook URL",
                      );
                    }
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Webhook Secret</Label>
                <Input
                  value={webhookSecret}
                  onChange={(e) => setWebhookSecret(e.target.value)}
                  placeholder="Optional signing secret"
                  className="h-8 text-xs"
                  onBlur={async () => {
                    try {
                      await updateForm(formId, {
                        webhookSecret: webhookSecret || undefined,
                      });
                    } catch {
                      toast.error("Failed to save webhook secret");
                    }
                  }}
                />
              </div>
                </>
              )}
            </div>

            <Separator className="my-4" />

            {/* Auto-responder (Pro+ only) */}
            <div className="space-y-3">
              <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Auto-responder
              </Label>
              {!coreUnlocked ? (
                <div className="rounded-lg border border-dashed p-4 text-center">
                  <p className="text-sm text-muted-foreground">
                    Auto-responder emails require a PRO or BUSINESS plan.
                  </p>
                  <Link
                    href="/dashboard/billing"
                    className="mt-1 inline-block text-sm font-medium text-primary hover:underline"
                  >
                    Upgrade &rarr;
                  </Link>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">Send confirmation</p>
                      <p className="text-xs text-muted-foreground">
                        Auto-reply to respondent&apos;s email
                      </p>
                    </div>
                    <Switch
                      checked={autoResponderEnabled}
                      onCheckedChange={async (checked) => {
                        setAutoResponderEnabled(checked);
                        await updateForm(formId, { autoResponderEnabled: checked });
                      }}
                    />
                  </div>
                  {autoResponderEnabled && (
                    <>
                      <div className="space-y-2">
                        <Label className="text-xs">Subject</Label>
                        <Input
                          value={autoResponderSubject}
                          onChange={(e) => setAutoResponderSubject(e.target.value)}
                          placeholder="Thanks for your response!"
                          className="h-8 text-xs"
                          onBlur={async () => {
                            try {
                              await updateForm(formId, {
                                autoResponderSubject: autoResponderSubject,
                              });
                            } catch {
                              toast.error("Failed to save auto-responder subject");
                            }
                          }}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs">Message</Label>
                        <Textarea
                          value={autoResponderMessage}
                          onChange={(e) => setAutoResponderMessage(e.target.value)}
                          placeholder="Thank you for filling out our form..."
                          className="text-xs"
                          rows={3}
                          onBlur={async () => {
                            try {
                              await updateForm(formId, {
                                autoResponderMessage: autoResponderMessage,
                              });
                            } catch {
                              toast.error("Failed to save auto-responder message");
                            }
                          }}
                        />
                      </div>
                    </>
                  )}
                </>
              )}
            </div>

            {!isOssEdition() && (
              <>
            <Separator className="my-4" />

            {/* Collect Payments */}
            <div className="space-y-3">
              <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <DollarSign className="mr-1 inline-block size-3" />
                Collect Payments
              </Label>
              {!coreUnlocked ? (
                <div className="rounded-lg border border-dashed p-4 text-center">
                  <p className="text-sm text-muted-foreground">
                    Payment collection requires a PRO or BUSINESS plan.
                  </p>
                  <Link
                    href="/dashboard/billing"
                    className="mt-1 inline-block text-sm font-medium text-primary hover:underline"
                  >
                    Upgrade →
                  </Link>
                </div>
              ) : !hasConnectAccount ? (
                <div className="rounded-lg border border-dashed p-4 text-center">
                  <p className="text-sm text-muted-foreground">
                    Connect your Stripe account to collect payments.
                  </p>
                  <Link
                    href="/dashboard/settings/payments"
                    className="mt-1 inline-block text-sm font-medium text-primary hover:underline"
                  >
                    Connect Stripe →
                  </Link>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">Enable payments</p>
                      <p className="text-xs text-muted-foreground">
                        Charge respondents before submission
                      </p>
                    </div>
                    <Switch
                      checked={paymentEnabled}
                      onCheckedChange={async (checked) => {
                        setPaymentEnabled(checked);
                        await updateForm(formId, { paymentEnabled: checked });
                      }}
                    />
                  </div>
                  {paymentEnabled && (
                    <>
                      {/* Currency selector — always visible */}
                      <div className="space-y-2">
                        <Label className="text-xs">Currency</Label>
                        <Select
                          value={paymentCurrency}
                          onValueChange={async (value) => {
                            setPaymentCurrency(value);
                            const newCurrency = getCurrency(value);
                            // Revalidate simple amount
                            if (paymentMode === "simple") {
                              const currentSmallest = toSmallestUnit(
                                parseFloat(paymentAmount),
                                value,
                              );
                              if (
                                !isNaN(currentSmallest) &&
                                currentSmallest >= newCurrency.minAmount
                              ) {
                                await updateForm(formId, {
                                  paymentCurrency: value,
                                  paymentAmount: currentSmallest,
                                });
                              } else {
                                await updateForm(formId, {
                                  paymentCurrency: value,
                                });
                              }
                            } else {
                              // Tiers mode: just save currency, validation happens on tier save
                              await updateForm(formId, {
                                paymentCurrency: value,
                              });
                            }
                          }}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="max-h-60">
                            {CURRENCIES.map((c) => (
                              <SelectItem key={c.code} value={c.code}>
                                {c.code.toUpperCase()} ({c.symbol})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Mode toggle */}
                      <div className="space-y-2">
                        <Label className="text-xs">Payment Mode</Label>
                        <div className="flex gap-1">
                          {(
                            [
                              { key: "simple", label: "Fixed Amount" },
                              { key: "tiers", label: "Multiple Options" },
                            ] as const
                          ).map(({ key, label }) => (
                            <button
                              key={key}
                              onClick={async () => {
                                setPaymentMode(key);
                                if (key === "simple") {
                                  // Switching to simple: clear options
                                  setPaymentOptions([]);
                                  try {
                                    await updateForm(formId, {
                                      paymentOptions: null,
                                    });
                                  } catch {
                                    toast.error("Failed to update payment mode");
                                  }
                                } else {
                                  // Switching to tiers: clear simple amount
                                  setPaymentAmount("");
                                  try {
                                    await updateForm(formId, {
                                      paymentAmount: 0,
                                    });
                                  } catch {
                                    toast.error("Failed to update payment mode");
                                  }
                                }
                              }}
                              className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                                paymentMode === key
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-muted text-muted-foreground hover:bg-muted/80"
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {paymentMode === "simple" ? (
                        <>
                          {/* Fixed amount */}
                          <div className="space-y-2">
                            <Label className="text-xs">Amount</Label>
                            <Input
                              type="number"
                              step={
                                getCurrency(paymentCurrency).zeroDecimal
                                  ? "1"
                                  : "0.01"
                              }
                              min={getMinDisplayAmount(paymentCurrency)}
                              value={paymentAmount}
                              onChange={(e) => setPaymentAmount(e.target.value)}
                              placeholder={getMinDisplayAmount(
                                paymentCurrency,
                              ).toString()}
                              className="h-8 text-xs"
                              onBlur={async () => {
                                try {
                                  const currency = getCurrency(paymentCurrency);
                                  const smallest = toSmallestUnit(
                                    parseFloat(paymentAmount),
                                    paymentCurrency,
                                  );
                                  if (
                                    !isNaN(smallest) &&
                                    smallest >= currency.minAmount
                                  ) {
                                    await updateForm(formId, {
                                      paymentAmount: smallest,
                                    });
                                  }
                                } catch {
                                  toast.error("Failed to save payment amount");
                                }
                              }}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label className="text-xs">Description</Label>
                            <Input
                              value={paymentDescription}
                              onChange={(e) =>
                                setPaymentDescription(e.target.value)
                              }
                              placeholder="e.g., Registration fee"
                              className="h-8 text-xs"
                              onBlur={async () => {
                                try {
                                  await updateForm(formId, {
                                    paymentDescription: paymentDescription,
                                  });
                                } catch {
                                  toast.error(
                                    "Failed to save payment description",
                                  );
                                }
                              }}
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          {/* Multiple Options / Tiers */}
                          <div className="space-y-2">
                            <Label className="text-xs">Selection Mode</Label>
                            <Select
                              value={paymentSelectionMode}
                              onValueChange={async (
                                value: PaymentSelectionMode,
                              ) => {
                                setPaymentSelectionMode(value);
                                try {
                                  await updateForm(formId, {
                                    paymentSelectionMode: value,
                                  });
                                } catch {
                                  toast.error("Failed to save selection mode");
                                }
                              }}
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="single">
                                  Single choice
                                </SelectItem>
                                <SelectItem value="multi">
                                  Multiple choices
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-2">
                            <Label className="text-xs">Options</Label>
                            <div className="space-y-2">
                              {paymentOptions.map((opt, idx) => (
                                <div
                                  key={opt.id}
                                  className="flex items-center gap-1.5"
                                >
                                  <Input
                                    value={opt.label}
                                    onChange={(e) => {
                                      const next = [...paymentOptions];
                                      next[idx] = {
                                        ...next[idx],
                                        label: e.target.value,
                                      };
                                      setPaymentOptions(next);
                                    }}
                                    placeholder="Label"
                                    className="h-8 flex-1 text-xs"
                                    onBlur={async () => {
                                      const valid = paymentOptions.filter(
                                        (o) => o.label.trim() && o.amount > 0,
                                      );
                                      if (valid.length > 0) {
                                        try {
                                          await updateForm(formId, {
                                            paymentOptions: valid,
                                          });
                                        } catch {
                                          toast.error(
                                            "Failed to save options",
                                          );
                                        }
                                      }
                                    }}
                                  />
                                  <Input
                                    type="number"
                                    step={
                                      getCurrency(paymentCurrency).zeroDecimal
                                        ? "1"
                                        : "0.01"
                                    }
                                    min={getMinDisplayAmount(paymentCurrency)}
                                    value={
                                      opt.amount > 0
                                        ? fromSmallestUnit(
                                            opt.amount,
                                            paymentCurrency,
                                          )
                                        : ""
                                    }
                                    onChange={(e) => {
                                      const next = [...paymentOptions];
                                      const display = parseFloat(
                                        e.target.value,
                                      );
                                      next[idx] = {
                                        ...next[idx],
                                        amount: isNaN(display)
                                          ? 0
                                          : toSmallestUnit(
                                              display,
                                              paymentCurrency,
                                            ),
                                      };
                                      setPaymentOptions(next);
                                    }}
                                    placeholder={getCurrency(
                                      paymentCurrency,
                                    ).symbol}
                                    className="h-8 w-24 text-xs"
                                    onBlur={async () => {
                                      const valid = paymentOptions.filter(
                                        (o) => o.label.trim() && o.amount > 0,
                                      );
                                      if (valid.length > 0) {
                                        try {
                                          await updateForm(formId, {
                                            paymentOptions: valid,
                                          });
                                        } catch {
                                          toast.error(
                                            "Failed to save options",
                                          );
                                        }
                                      }
                                    }}
                                  />
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="size-8 shrink-0"
                                    onClick={async () => {
                                      const next = paymentOptions.filter(
                                        (_, i) => i !== idx,
                                      );
                                      setPaymentOptions(next);
                                      const valid = next.filter(
                                        (o) => o.label.trim() && o.amount > 0,
                                      );
                                      try {
                                        await updateForm(formId, {
                                          paymentOptions:
                                            valid.length > 0 ? valid : null,
                                        });
                                      } catch {
                                        toast.error("Failed to save options");
                                      }
                                    }}
                                  >
                                    <X className="size-3.5" />
                                  </Button>
                                </div>
                              ))}
                            </div>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 w-full text-xs"
                              onClick={() => {
                                setPaymentOptions((prev) => [
                                  ...prev,
                                  {
                                    id: crypto.randomUUID(),
                                    label: "",
                                    amount: 0,
                                  },
                                ]);
                              }}
                            >
                              <Plus className="mr-1 size-3.5" />
                              Add Option
                            </Button>
                          </div>
                        </>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
              </>
            )}
              </>
            )}

          </div>
        )}
      </div>
    </div>
  );
}
