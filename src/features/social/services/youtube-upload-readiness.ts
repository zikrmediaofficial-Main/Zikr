/**
 * Whether the admin may say "YouTube upload is ready", and whether it may release
 * YouTube rows that were held back for credentials.
 *
 * The rule is the one the publisher workflow applies on every run: a stored
 * credential with a refresh token and the upload/read scopes (the token reader
 * throws or returns null when any of that is missing), and a channel that answers.
 * It deliberately does not read SOCIAL_PUBLISH_YOUTUBE_ENABLED. That flag is
 * computed inside the workflow run and written to the workflow's own environment;
 * the admin Worker never has it, so reading it here made the card say "not ready"
 * and made the explicit release refuse with a reason that was not true.
 */
export function isYouTubeUploadReady(input: {
  uploadRefreshToken: string | null | undefined;
  channelHealthStatus: string | null | undefined;
}): boolean {
  return Boolean(input.uploadRefreshToken?.trim()) && input.channelHealthStatus === "connected";
}
