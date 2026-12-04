import { normalizeKenyanPhone } from "@/lib/mpesa";

export interface ValidatedOrganizerSignup {
  valid: boolean;
  error?: string;
  data?: {
    fullName: string;
    organizationName: string;
    email: string;
    phone: string;
    password: string;
  };
}

/**
 * Validates incoming organizer account creation payload.
 */
export function validateOrganizerSignup(
  raw: Record<string, unknown>
): ValidatedOrganizerSignup {
  const fullName = String(raw.fullName || "").trim().slice(0, 80);
  const organizationName = String(raw.organizationName || "").trim().slice(0, 100);
  const email = String(raw.email || "").trim().toLowerCase().slice(0, 120);
  const password = String(raw.password || "");
  const phoneInput = String(raw.phone || "");

  if (!fullName || !email || !password) {
    return {
      valid: false,
      error: "Full name, email address, and password are required.",
    };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { valid: false, error: "Please enter a valid email address." };
  }

  if (password.length < 8) {
    return {
      valid: false,
      error: "Password must be at least 8 characters long.",
    };
  }

  const norm = normalizeKenyanPhone(phoneInput);
  if (!norm.isValid) {
    return {
      valid: false,
      error: norm.error || "Please enter a valid Kenyan mobile number.",
    };
  }

  return {
    valid: true,
    data: {
      fullName,
      organizationName: organizationName || fullName,
      email,
      phone: norm.phone,
      password,
    },
  };
}
