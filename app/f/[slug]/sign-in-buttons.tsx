"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { signIn, signOut } from "next-auth/react";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { Icons } from "@/components/shared/icons";

/**
 * The buttons on a private form's sign-in screens. Google sign-in can't run
 * inside an iframe, so an embedded form only offers to open itself in a new
 * tab.
 */
export function SignInButtons({
  slug,
  mode,
  googleEnabled,
  allowedEmailDomains,
}: {
  slug: string;
  /** signed-out: offer to sign in. wrong-domain: offer to switch account. */
  mode: "signed-out" | "wrong-domain";
  googleEnabled: boolean;
  allowedEmailDomains: string[];
}) {
  const [loading, setLoading] = useState(false);
  // Known only in the browser, so decided after hydration.
  const [inIframe, setInIframe] = useState(false);
  useEffect(() => setInIframe(window.self !== window.top), []);
  const formPath = `/f/${slug}`;

  if (inIframe) {
    return (
      <a
        href={formPath}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(buttonVariants({ size: "lg" }))}
      >
        Open form in a new tab
      </a>
    );
  }

  if (mode === "wrong-domain") {
    // Signing in with Google while signed in would link the new Google
    // account to the current user, so sign out first.
    return (
      <button
        type="button"
        className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
        disabled={loading}
        onClick={() => {
          setLoading(true);
          signOut({ redirectTo: formPath });
        }}
      >
        {loading && <Icons.spinner className="mr-2 size-4 animate-spin" />}
        Sign out and use another account
      </button>
    );
  }

  if (!googleEnabled) {
    return (
      <Link
        href={`/login?from=${encodeURIComponent(formPath)}`}
        className={cn(buttonVariants({ size: "lg" }))}
      >
        Sign in
      </Link>
    );
  }

  return (
    <button
      type="button"
      className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
      disabled={loading}
      onClick={() => {
        setLoading(true);
        signIn(
          "google",
          { redirectTo: formPath },
          {
            prompt: "select_account",
            // Only a hint for Google's account picker; the server checks
            // the domain either way.
            ...(allowedEmailDomains.length === 1
              ? { hd: allowedEmailDomains[0] }
              : {}),
          },
        );
      }}
    >
      {loading ? (
        <Icons.spinner className="mr-2 size-4 animate-spin" />
      ) : (
        <Icons.google className="mr-2 size-4" />
      )}
      Sign in with Google
    </button>
  );
}
