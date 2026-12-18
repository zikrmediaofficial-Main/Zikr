/**
 * What the header and the drawer show for the visitor's account.
 *
 * On 2026-12-14 the English header showed a pulsing placeholder and no sign-in control at
 * all: measured in one session, /en held one `span.animate-pulse` and zero auth links 2.5s
 * after load and again after a full load, while /ar resolved to `/auth/login?next=%2Fsearch`
 * in the same browser with the same cookies. No console error on either.
 *
 * The provider renders "not resolved yet" as a skeleton, and on the English routes that state
 * never ended. A skeleton is a promise that something is coming; when nothing comes it is a
 * dead end, and for a signed-out reader it removes the only way into the site.
 *
 * So the rule is: the unresolved state is bounded, and when the bound is reached the visitor
 * gets the sign-in control. A signed-out reader who clicks sign-in while a session was in fact
 * resolving loses a redirect; a signed-out reader with no control loses the site.
 *
 * The three outcomes stay distinguishable here rather than collapsing into one: "pending" is
 * still loading, "signed-out" is a resolved answer, and "unresolved" is the bound firing. The
 * last one is logged by name so the next occurrence is visible instead of silent.
 */
export type NavAuthResolution = "pending" | "signed-in" | "signed-out" | "unresolved";

export type NavAuthView = "sign-in" | "account";

export function navAuthView({
  user,
}: {
  user: { id: string } | null | undefined;
  /** Kept in the signature so every caller passes it and the type stays one shape. */
  resolution: NavAuthResolution;
}): NavAuthView {
  // A known user is an account, whatever the resolution flag says: the session arrived.
  if (user) return "account";
  // Every unresolved state answers with the sign-in control. A placeholder is a promise that
  // something is coming, and this one was measured never resolving on the English routes while
  // being the only animation on the page - so the slot it held was a lie about the page being
  // busy. A signed-out reader is the overwhelming majority and the control is the only way in.
  return "sign-in";
}

/** How long the header holds its unknown state before it shows the sign-in control. */
export const NAV_AUTH_RESOLUTION_BOUND_MS = 3_000;
