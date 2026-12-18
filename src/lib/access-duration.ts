export type AccessDurationType = "PERBULAN" | "PERTAHUN" | "PERMANEN";
export type AccessStatus = "AKTIF" | "KEDALUWARSA" | "DINONAKTIFKAN" | "PERMANEN";

/**
 * Exact calendar month / year calculation:
 * e.g. 2026-12-19 + 1 calendar month => 2027-01-19 (handles month-end overflow cleanly)
 * e.g. 2026-12-19 + 1 calendar year => 2027-12-19
 */
export function calculateExpiryDate(
  startsAt: Date,
  durationType: AccessDurationType
): Date | null {
  if (durationType === "PERMANEN") {
    return null;
  }

  const result = new Date(startsAt.getTime());
  if (durationType === "PERBULAN") {
    const targetDay = result.getDate();
    result.setMonth(result.getMonth() + 1);
    // Clamp overflow (e.g. Jan 31 -> Feb 28)
    if (result.getDate() !== targetDay) {
      result.setDate(0);
    }
    return result;
  }

  if (durationType === "PERTAHUN") {
    const targetMonth = result.getMonth();
    result.setFullYear(result.getFullYear() + 1);
    if (result.getMonth() !== targetMonth) {
      result.setDate(0);
    }
    return result;
  }

  return null;
}

export function extendExpiryDate(
  currentExpiry: Date | null,
  durationType: AccessDurationType,
  now = new Date()
): Date | null {
  if (durationType === "PERMANEN") return null;
  const base = currentExpiry && currentExpiry.getTime() > now.getTime() ? currentExpiry : now;
  return calculateExpiryDate(base, durationType);
}

/**
 * Evaluates effective access status checking both explicit disabled status and expiration timestamp.
 */
export function evaluateAccessStatus(
  storedStatus: AccessStatus,
  durationType: AccessDurationType,
  expiresAt: Date | string | null,
  now = new Date()
): { effectiveStatus: AccessStatus; isActive: boolean; isExpired: boolean } {
  if (storedStatus === "DINONAKTIFKAN") {
    return { effectiveStatus: "DINONAKTIFKAN", isActive: false, isExpired: false };
  }

  if (durationType === "PERMANEN" || storedStatus === "PERMANEN") {
    return { effectiveStatus: "PERMANEN", isActive: true, isExpired: false };
  }

  if (expiresAt) {
    const exp = typeof expiresAt === "string" ? new Date(expiresAt) : expiresAt;
    if (exp.getTime() <= now.getTime()) {
      return { effectiveStatus: "KEDALUWARSA", isActive: false, isExpired: true };
    }
  }

  if (storedStatus === "KEDALUWARSA") {
    return { effectiveStatus: "KEDALUWARSA", isActive: false, isExpired: true };
  }

  return { effectiveStatus: "AKTIF", isActive: true, isExpired: false };
}
