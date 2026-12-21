// Paid iPhone release UX policy, intentionally not wired into the current beta.
// Only call with a session and entitlement returned by the trusted auth/verification service.
// A client-side decision NEVER authorizes a server-side write or Apple purchase.
export function subscriptionAccess({ accountId, verification, nowMs = Date.now() } = {}) {
  const signedIn = typeof accountId === 'string' && accountId.length > 0;
  const base = {
    canUseCalculator: false, canScanDocuments: false, canCreateTrips: false,
    canEditRecords: false, canTrackFuel: false, canTrackBusinessCosts: false,
    canViewRecords: signedIn, canExportRecords: signedIn, canDeleteAccount: signedIn,
    canManageSubscription: signedIn, canRestorePurchases: signedIn
  };
  if (!signedIn) return { ...base, screen: 'sign-in' };
  if (!verification || verification.accountId !== accountId ||
      !Number.isFinite(verification.validUntilMs) || verification.validUntilMs <= nowMs)
    return { ...base, screen: 'checking-access' };
  if (!['trial', 'subscribed'].includes(verification.status))
    return { ...base, screen: verification.status === 'inactive' ? 'choose-plan' : 'checking-access' };
  if (!Number.isFinite(verification.expiresAtMs) || verification.expiresAtMs <= nowMs)
    return { ...base, screen: 'choose-plan' };
  return {
    ...base, screen: 'app',
    canUseCalculator: true, canScanDocuments: true, canCreateTrips: true,
    canEditRecords: true, canTrackFuel: true, canTrackBusinessCosts: true
  };
}
