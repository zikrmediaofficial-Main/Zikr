/**
 * The accounts ZIKR publishes from, as links a public page can render.
 *
 * They live here rather than typed into each page because the same URL is now
 * needed on more than one surface, and a handle copied by hand drifts: the
 * contact page and the footer already disagree on the capitalisation of the
 * YouTube handle. One constant per platform means one place to correct.
 *
 * The TikTok handle ends in a double l. That is the account's real handle, not a
 * typo: it is what the owner sent, and it matches the display name «Zikr | ذكر».
 */
export const OFFICIAL_YOUTUBE_URL = "https://www.youtube.com/@ZikrMediaOfficial";
export const OFFICIAL_FACEBOOK_URL = "https://www.facebook.com/zikrmediaofficial1";
export const OFFICIAL_TIKTOK_HANDLE = "zikrmediaofficiall";
export const OFFICIAL_TIKTOK_URL = `https://www.tiktok.com/@${OFFICIAL_TIKTOK_HANDLE}`;
