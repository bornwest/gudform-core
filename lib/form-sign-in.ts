import "server-only";

import { env } from "@/env.mjs";
import { isEmailDomainAllowed, type Respondent } from "@/lib/form-respondents";
import { getCurrentUser } from "@/lib/session";

// Private forms ("Require sign-in") make respondents sign in before they see
// the form. Respondents use the same accounts as form creators: the sign-in
// screen offers Google, but any signed-in account with an email gets through.
// A form can limit respondents to some email domains.

export const SIGN_IN_REQUIRED_MESSAGE =
  "Sign in with an allowed account to fill in this form.";

type SignInSettings = {
  requireSignIn: boolean;
  allowedEmailDomains: string[];
  oneResponsePerBrowser: boolean;
};

export type SignInCheck =
  | { status: "not-required" }
  | { status: "signed-out" }
  | { status: "wrong-domain"; email: string }
  | { status: "ok"; respondent: Respondent };

/**
 * Whether the sign-in screen can offer Google. Same check auth.config.ts
 * uses to register the Google provider, so the two can't disagree. Unlike
 * the creators' login page, it doesn't need NEXT_PUBLIC_GOOGLE_AUTH.
 */
export function isGoogleSignInConfigured(): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

/** Whether the current visitor may fill in the form. */
export async function checkFormSignIn(
  form: SignInSettings,
): Promise<SignInCheck> {
  if (!form.requireSignIn) return { status: "not-required" };

  const user = await getCurrentUser();
  if (!user?.id || !user.email) return { status: "signed-out" };

  const email = user.email.toLowerCase();
  if (!isEmailDomainAllowed(email, form.allowedEmailDomains)) {
    return { status: "wrong-domain", email };
  }
  return {
    status: "ok",
    respondent: {
      userId: user.id,
      email,
      onePerPerson: form.oneResponsePerBrowser,
    },
  };
}
