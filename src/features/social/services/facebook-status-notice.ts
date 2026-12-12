/**
 * The /admin/social page reads ?facebook=<status> once, after Meta sends the
 * administrator back from the connect flow, and shows it as an error card.
 * That card is a record of one past attempt, not of the connection. The live
 * connection state comes from the credential row (health.facebookConnectionStatus)
 * and is what the Connections tab renders. When the two disagree the live state
 * wins, otherwise the publishing tab keeps showing a failure the row no longer has.
 */
export type FacebookLiveStatus =
  | "connected"
  | "disabled"
  | "not_connected"
  | "reauthorization_required"
  | "permission_error"
  | "error"
  | undefined;

/** True when a notice that came from the URL must not be shown over a healthy connection. */
export function isFacebookQueryNoticeStale(
  queryStatus: string | null | undefined,
  live: FacebookLiveStatus,
): boolean {
  if (!queryStatus) return false;
  if (queryStatus === "connected") return false;
  return live === "connected";
}

/** The address with the one-shot status params removed, so a refresh cannot bring the notice back. */
export function stripFacebookQueryParams(search: string): string {
  const params = new URLSearchParams(search);
  params.delete("facebook");
  params.delete("insights");
  const rest = params.toString();
  return rest ? "?" + rest : "";
}
