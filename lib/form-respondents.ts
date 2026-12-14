import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db";
import { ALREADY_RESPONDED_MESSAGE } from "@/lib/responded-cookie";

// Respondents of private forms ("Require sign-in"): who they are, which
// email domains may respond, and who already responded. The sign-in check
// itself is in lib/form-sign-in.ts.

/**
 * The signed-in person filling in a private form. onePerPerson: the form
 * has "One response per person" on, so saving the response records them.
 */
export type Respondent = {
  userId: string;
  email: string;
  onePerPerson: boolean;
};

export class AlreadyRespondedError extends Error {
  constructor() {
    super(ALREADY_RESPONDED_MESSAGE);
    this.name = "AlreadyRespondedError";
  }
}

const DOMAIN_PATTERN =
  /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/**
 * Cleans the domains a creator typed: lowercase, no leading "@", no
 * duplicates or blanks. Throws on anything that isn't a domain.
 */
export function normalizeEmailDomains(domains: string[]): string[] {
  const cleaned = new Set<string>();
  for (const raw of domains) {
    const domain = raw.trim().toLowerCase().replace(/^@+/, "");
    if (!domain) continue;
    if (!DOMAIN_PATTERN.test(domain)) {
      throw new Error(`"${raw.trim()}" isn't a valid email domain`);
    }
    cleaned.add(domain);
  }
  return Array.from(cleaned);
}

/** Exact domain match: "bornwest.com" doesn't let in "mail.bornwest.com". */
export function isEmailDomainAllowed(
  email: string,
  allowedDomains: string[],
): boolean {
  if (allowedDomains.length === 0) return true;
  const domain = email.split("@").pop()?.toLowerCase() ?? "";
  return allowedDomains.includes(domain);
}

/**
 * True when this person already responded to a private form with "One
 * response per person" on. Like the browser cookie, a payment response
 * counts once checkout starts.
 */
export async function hasRespondentResponded(
  formId: string,
  userId: string,
): Promise<boolean> {
  const row = await prisma.formRespondent.findUnique({
    where: { formId_userId: { formId, userId } },
    select: { id: true },
  });
  return Boolean(row);
}

/**
 * Records that this person responded, inside the transaction that saves
 * their response. Throws AlreadyRespondedError if they already had, which
 * rolls the response back too.
 */
export async function recordRespondent(
  tx: Prisma.TransactionClient,
  formId: string,
  respondent: Respondent,
): Promise<void> {
  if (!respondent.onePerPerson) return;
  // skipDuplicates instead of catching a unique-constraint error: a failed
  // statement would abort the whole Postgres transaction.
  const { count } = await tx.formRespondent.createMany({
    data: [{ formId, userId: respondent.userId }],
    skipDuplicates: true,
  });
  if (count === 0) throw new AlreadyRespondedError();
}
