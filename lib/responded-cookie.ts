// Forms with "One response per browser" on set a cookie after a successful
// submission. The form page then shows "already responded" instead of the
// form, and the submit endpoints refuse another response from that browser.
// The cookie holds no identifier, just a marker per form, so anonymous forms
// stay anonymous. It's a light check: a private window, another browser or
// clearing cookies gets past it.

export const ALREADY_RESPONDED_MESSAGE =
  "You've already responded to this form. Thank you!";

export function respondedCookieName(formId: string): string {
  return `gf_responded_${formId}`;
}

/**
 * In production the cookie is SameSite=None so it also works when the form
 * is embedded in an iframe on another site (browsers that block third-party
 * cookies will still drop it there). Local development is plain http, so it
 * stays Lax there.
 */
export function respondedCookieOptions() {
  const production = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: production,
    sameSite: production ? ("none" as const) : ("lax" as const),
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  };
}
