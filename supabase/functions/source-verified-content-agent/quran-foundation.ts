export type QuranFoundationEnvironment = "prelive" | "production";

type FetchLike = typeof fetch;

type QuranFoundationClientOptions = {
  clientId: string;
  clientSecret: string;
  environment?: string;
  fetchImpl?: FetchLike;
  now?: () => number;
};

type CachedToken = {
  value: string;
  expiresAt: number;
};

type ContentScope = "content.quran.read" | "content.tafsirs.read";

const ENVIRONMENT_URLS = {
  prelive: {
    auth: "https://prelive-oauth2.quran.foundation",
    api: "https://apis-prelive.quran.foundation",
  },
  production: {
    auth: "https://oauth2.quran.foundation",
    api: "https://apis.quran.foundation",
  },
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getProviderErrorType(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  const value = payload.type ?? payload.error;
  return typeof value === "string" ? value : null;
}

/**
 * Server-only Quran Foundation Content API client.
 * Keeps distinct scope tokens for Quran text and tafsir resources. Existing
 * credentials approved for the legacy "content" parent scope are supported
 * only when the requested granular scope is explicitly rejected as invalid.
 */
export function createQuranFoundationClient(options: QuranFoundationClientOptions) {
  const environment = (options.environment ?? "prelive") as QuranFoundationEnvironment;
  const urls = ENVIRONMENT_URLS[environment];
  if (!urls) throw new Error("QF_ENV must be 'prelive' or 'production'.");
  if (!options.clientId || !options.clientSecret) {
    throw new Error("Quran Foundation credentials are not configured.");
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const cachedTokens = new Map<ContentScope, CachedToken>();
  const inFlightTokens = new Map<ContentScope, Promise<string>>();

  async function requestToken(scope: ContentScope): Promise<string> {
    const scopes = [scope, "content"];
    let lastStatus = 0;
    let lastErrorType: string | null = null;

    for (let index = 0; index < scopes.length; index += 1) {
      const response = await fetchImpl(`${urls.auth}/oauth2/token`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${btoa(`${options.clientId}:${options.clientSecret}`)}`,
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: new URLSearchParams({
          grant_type: "client_credentials",
          scope: scopes[index],
        }).toString(),
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });

      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        lastStatus = response.status;
        lastErrorType = getProviderErrorType(payload);
        const invalidScope = response.status === 400 && (
          lastErrorType === "invalid_scope" ||
          (isRecord(payload) && typeof payload.message === "string" &&
            payload.message.toLowerCase().includes("invalid_scope"))
        );
        if (index === 0 && invalidScope) continue;
        throw new Error(
          `Quran Foundation token request failed (HTTP ${response.status}${lastErrorType ? `, ${lastErrorType}` : ""}).`,
        );
      }

      if (!isRecord(payload) ||
          typeof payload.access_token !== "string" || !payload.access_token ||
          typeof payload.expires_in !== "number" || !Number.isFinite(payload.expires_in) ||
          payload.expires_in <= 0) {
        throw new Error("Quran Foundation returned an invalid token response.");
      }
      const token = {
        value: payload.access_token,
        expiresAt: now() + payload.expires_in * 1000,
      };
      cachedTokens.set(scope, token);
      return token.value;
    }

    throw new Error(
      `Quran Foundation token request failed (HTTP ${lastStatus}${lastErrorType ? `, ${lastErrorType}` : ""}).`,
    );
  }

  async function getAccessToken(scope: ContentScope): Promise<string> {
    const cached = cachedTokens.get(scope);
    if (cached && now() < cached.expiresAt - 30_000) return cached.value;

    let inFlight = inFlightTokens.get(scope);
    if (!inFlight) {
      inFlight = requestToken(scope).finally(() => inFlightTokens.delete(scope));
      inFlightTokens.set(scope, inFlight);
    }
    return inFlight;
  }

  async function requestJson(path: string, scope: ContentScope): Promise<unknown> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const token = await getAccessToken(scope);
      const response = await fetchImpl(`${urls.api}/content/api/v4${path}`, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "x-auth-token": token,
          "x-client-id": options.clientId,
        },
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });

      if (response.status === 401 && attempt === 0) {
        cachedTokens.delete(scope);
        continue;
      }
      if (!response.ok) {
        throw new Error(`Quran Foundation content request failed (HTTP ${response.status}).`);
      }
      return await response.json();
    }
    throw new Error("Quran Foundation request remained unauthorized after one retry.");
  }

  function pageQuery(page: number, perPage: number): string {
    if (!Number.isInteger(page) || page < 1) throw new Error("page must be a positive integer.");
    if (!Number.isInteger(perPage) || perPage < 1 || perPage > 50) {
      throw new Error("perPage must be between 1 and 50.");
    }
    return new URLSearchParams({ page: String(page), per_page: String(perPage) }).toString();
  }

  async function fetchChapters(): Promise<unknown> {
    return requestJson("/chapters", "content.quran.read");
  }

  async function fetchVersesByChapter(
    chapterNumber: number,
    page = 1,
    perPage = 50,
  ): Promise<unknown> {
    if (!Number.isInteger(chapterNumber) || chapterNumber < 1 || chapterNumber > 114) {
      throw new Error("chapterNumber must be between 1 and 114.");
    }
    const query = new URLSearchParams({
      language: "ar",
      words: "false",
      fields: "text_uthmani,chapter_id",
      ...Object.fromEntries(new URLSearchParams(pageQuery(page, perPage))),
    });
    return requestJson(`/verses/by_chapter/${chapterNumber}?${query}`, "content.quran.read");
  }

  async function fetchTafsirResources(language = "ar"): Promise<unknown> {
    if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(language)) {
      throw new Error("language must be a valid language code.");
    }
    const query = new URLSearchParams({ language });
    return requestJson(`/resources/tafsirs?${query}`, "content.tafsirs.read");
  }

  async function fetchTafsirsByChapter(
    resourceId: number,
    chapterNumber: number,
    page = 1,
    perPage = 50,
  ): Promise<unknown> {
    if (!Number.isInteger(resourceId) || resourceId < 1) {
      throw new Error("resourceId must be a positive integer.");
    }
    if (!Number.isInteger(chapterNumber) || chapterNumber < 1 || chapterNumber > 114) {
      throw new Error("chapterNumber must be between 1 and 114.");
    }
    const query = new URLSearchParams({
      fields: "chapter_id,verse_number,verse_key,resource_name,language_name,id",
      ...Object.fromEntries(new URLSearchParams(pageQuery(page, perPage))),
    });
    return requestJson(
      `/tafsirs/${resourceId}/by_chapter/${chapterNumber}?${query}`,
      "content.tafsirs.read",
    );
  }

  return { fetchChapters, fetchVersesByChapter, fetchTafsirResources, fetchTafsirsByChapter };
}
