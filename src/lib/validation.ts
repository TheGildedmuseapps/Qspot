export const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export const LIMITS = {
  ID_MAX: 128,
  BUSINESS_NAME_MAX: 100,
  CATEGORY_MAX: 50,
  TAGLINE_MAX: 180,
  ADDRESS_MAX: 160,
  HOURS_MAX: 140,
  WIFI_MAX: 64,
  SPECIAL_TITLE_MAX: 100,
  SPECIAL_DESC_MAX: 240,
  WORKPLACE_CARE_MAX: 240,
  REVIEW_AUTHOR_MAX: 60,
  REVIEW_COMMENT_MAX: 400,
  PRIVATE_FEEDBACK_MAX: 500,
  STAFF_NAME_MAX: 50,
  STAFF_ROLE_MAX: 60,
  STAFF_PROMPT_MAX: 120,
  TIP_URL_MAX: 300,
  JOB_TITLE_MAX: 80,
  JOB_PAY_MAX: 50,
  JOB_SCHEDULE_MAX: 100,
  JOB_DESC_MAX: 400,
  APPLICANT_NAME_MAX: 80,
  CONTACT_MAX: 120,
  AVAILABILITY_MAX: 100,
  APPLICATION_NOTE_MAX: 400,
  SIGNED_NAME_MAX: 120,
} as const;

export function sanitizeId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || `spot-${Date.now().toString(36)}`;
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
