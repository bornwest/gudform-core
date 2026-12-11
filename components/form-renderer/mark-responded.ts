/**
 * Tells the server this browser has responded, so a "One response per
 * browser" form shows "already responded" next time. The server ignores it
 * for forms without that setting. Failures are ignored: the check is a
 * light one anyway.
 */
export function markResponded(formId: string, responseId: string): void {
  fetch(`/api/forms/${formId}/responded`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ responseId }),
    credentials: "same-origin",
    keepalive: true,
  }).catch(() => {});
}
