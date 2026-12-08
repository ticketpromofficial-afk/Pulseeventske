export interface ValidationResult {
  valid: boolean;
  error?: string;
  normalized?: string;
}

/**
 * Normalizes a Kenyan or international phone string for clean format validation.
 */
export function normalizePhoneInput(raw: string): string {
  return raw.trim().replace(/[\s\-()]/g, "");
}

/**
 * Smart phone format validator:
 * - Kenyan numbers: 07XXXXXXXX, 01XXXXXXXX, 2547XXXXXXXX, 2541XXXXXXXX, +2547XXXXXXXX, +2541XXXXXXXX
 * - International (when allowInternational is true): + followed by 8-15 digits
 */
export function validatePhone(
  value: string,
  options: { required?: boolean; allowInternational?: boolean } = {}
): ValidationResult {
  const { required = true, allowInternational = false } = options;
  const trimmed = value.trim();
  if (!trimmed) {
    return required
      ? { valid: false, error: "Phone is required." }
      : { valid: true, normalized: "" };
  }

  const compact = normalizePhoneInput(trimmed);
  if (/[^0-9+]/.test(compact) || (compact.indexOf("+") > 0)) {
    return { valid: false, error: "Phone must contain digits only." };
  }

  const kenyanPattern = /^(\+?254|0)?[17]\d{8}$/;
  if (kenyanPattern.test(compact)) {
    let digits = compact.replace(/^\+/, "");
    if (digits.startsWith("0")) {
      digits = `254${digits.slice(1)}`;
    } else if (!digits.startsWith("254")) {
      digits = `254${digits}`;
    }
    return { valid: true, normalized: digits };
  }

  if (allowInternational && /^\+[1-9]\d{7,14}$/.test(compact)) {
    return { valid: true, normalized: compact.replace(/^\+/, "") };
  }

  return {
    valid: false,
    error: "Enter a valid Kenyan mobile number starting with 07, 01, or +254.",
  };
}

/**
 * Smart email format validator with explicit local-part, domain, and TLD checks.
 */
export function validateEmail(
  value: string,
  options: { required?: boolean } = {}
): ValidationResult {
  const { required = true } = options;
  const trimmed = value.trim();
  if (!trimmed) {
    return required
      ? { valid: false, error: "Email address is required." }
      : { valid: true, normalized: "" };
  }

  if (/\s/.test(trimmed)) {
    return { valid: false, error: "Email address cannot contain spaces." };
  }

  const emailRegex = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  if (!emailRegex.test(trimmed) || trimmed.includes("..")) {
    return { valid: false, error: "Enter a valid email address." };
  }

  return { valid: true, normalized: trimmed.toLowerCase() };
}

/**
 * Validates full human/organizer name: letters & basic punctuation, no digits-only or URLs.
 */
export function validatePersonName(
  value: string,
  options: { required?: boolean; label?: string; minLength?: number } = {}
): ValidationResult {
  const { required = true, label = "Full Name", minLength = 2 } = options;
  const trimmed = value.trim();
  if (!trimmed) {
    return required
      ? { valid: false, error: `${label} is required.` }
      : { valid: true, normalized: "" };
  }

  if (trimmed.length < minLength) {
    return {
      valid: false,
      error: `${label} must be at least ${minLength} characters.`,
    };
  }

  if (/^[\d\s\-+().]+$/.test(trimmed) || /https?:\/\//i.test(trimmed)) {
    return {
      valid: false,
      error: `${label} must be a valid name, not a number or link.`,
    };
  }

  if (!/[A-Za-z\p{L}]/u.test(trimmed)) {
    return { valid: false, error: `${label} must contain letters.` };
  }

  return { valid: true, normalized: trimmed };
}

/**
 * Validates URLs (requiring http:// or https:// and valid hostname).
 */
export function validateHttpUrl(
  value: string,
  options: { required?: boolean; label?: string } = {}
): ValidationResult {
  const { required = false, label = "Link" } = options;
  const trimmed = value.trim();
  if (!trimmed) {
    return required
      ? { valid: false, error: `${label} is required.` }
      : { valid: true, normalized: "" };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        valid: false,
        error: `${label} must start with https:// or http://.`,
      };
    }
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      return { valid: false, error: `Enter a complete valid ${label.toLowerCase()}.` };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, error: `Enter a valid ${label.toLowerCase()} starting with https://.` };
  }
}

/**
 * Validates passwords (minimum 8 characters, not whitespace-only).
 */
export function validatePassword(
  value: string,
  options: { required?: boolean; minLength?: number } = {}
): ValidationResult {
  const { required = true, minLength = 8 } = options;
  if (!value) {
    return required ? { valid: false, error: "Password is required." } : { valid: true };
  }
  if (value.trim().length < minLength) {
    return {
      valid: false,
      error: `Password must be at least ${minLength} characters.`,
    };
  }
  return { valid: true };
}

/**
 * Validates required text fields (titles, venues, pitches, slugs).
 */
export function validateRequiredText(
  value: string,
  options: { label?: string; minLength?: number } = {}
): ValidationResult {
  const { label = "This field", minLength = 2 } = options;
  const trimmed = value.trim();
  if (!trimmed) {
    return { valid: false, error: `${label} is required.` };
  }
  if (trimmed.length < minLength) {
    return {
      valid: false,
      error: `${label} must be at least ${minLength} characters.`,
    };
  }
  return { valid: true, normalized: trimmed };
}

/**
 * Validates numeric ranges cleanly.
 */
export function validateNumberField(
  value: string | number,
  options: { required?: boolean; min?: number; max?: number; label?: string } = {}
): ValidationResult {
  const { required = true, min = 0, max = Number.MAX_SAFE_INTEGER, label = "Value" } = options;
  const raw = String(value ?? "").trim();
  if (!raw) {
    return required ? { valid: false, error: `${label} is required.` } : { valid: true };
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return { valid: false, error: `${label} must be a valid number.` };
  }
  if (num < min) {
    return { valid: false, error: `${label} must be at least ${min}.` };
  }
  if (num > max) {
    return { valid: false, error: `${label} cannot exceed ${max}.` };
  }
  return { valid: true, normalized: String(num) };
}
