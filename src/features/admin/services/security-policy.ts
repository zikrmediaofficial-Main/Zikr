/**
 * Missing or malformed security settings must never disable destructive-action MFA.
 * Only an explicit JSON boolean false opts out; every other value fails closed.
 *
 * This setting is the only switch. There used to be a second one: a call site could
 * pass `forceMfa` and demand a code no matter what the policy said. On 2026-12-11 the
 * owner asked for that gone, and it had already cost him: the four forced call sites
 * sent him to a step-up page that announced «تم تفعيل MFA للعمليات المدمرة» while the
 * setting said it was off, and the page could not complete because no authenticator
 * was enrolled. A step-up now happens exactly when this returns true.
 */
export function resolveDestructiveMfaRequirement(value: unknown): boolean {
  return value !== false;
}
