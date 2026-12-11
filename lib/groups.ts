// Shared rules for groups (reusable lists of names). Used by the server
// actions and by the groups page, so both reject the same input.

export const GROUP_NAME_MAX_LENGTH = 100;
export const GROUP_MEMBER_LABEL_MAX_LENGTH = 200;
export const GROUP_MAX_MEMBERS = 2000;

/** Splits pasted text into names: one per line, trimmed, blanks dropped. */
export function parseMemberLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function validateGroupName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Group name is required";
  if (trimmed.length > GROUP_NAME_MAX_LENGTH) {
    return `Group name must be ${GROUP_NAME_MAX_LENGTH} characters or fewer`;
  }
  return null;
}

/**
 * Checks a group's names: none blank, none too long, no duplicates (ignoring
 * case and surrounding spaces), and not too many. Returns the first problem.
 */
export function validateMemberLabels(labels: string[]): string | null {
  if (labels.length > GROUP_MAX_MEMBERS) {
    return `A group can have at most ${GROUP_MAX_MEMBERS} names`;
  }
  const seen = new Set<string>();
  for (const raw of labels) {
    const label = raw.trim();
    if (!label) return "Names can't be blank";
    if (label.length > GROUP_MEMBER_LABEL_MAX_LENGTH) {
      return `Names must be ${GROUP_MEMBER_LABEL_MAX_LENGTH} characters or fewer`;
    }
    const key = label.toLowerCase();
    if (seen.has(key)) return `"${label}" is in the list more than once`;
    seen.add(key);
  }
  return null;
}
