# Facebook reconnect runbook

Three times now the Facebook connection has been diagnosed from nothing, and each
time the same two facts took an hour to establish: which values the runtime is
missing, and which of the several failure messages means what. This is the short
version.

## What the connection actually is

Publishing to the Page needs a **Page access token** stored in the database, in
`social_platform_credentials`, for `platform = 'facebook'`. The app never mints
that token by itself: it comes from one OAuth round trip that a signed-in admin
performs from **Admin → مركز النشر → ربط/تجديد Facebook**.

The row as found on 12 December 2026:

| field | value |
| --- | --- |
| page_id | `993431613855177` |
| page_name | `ذكر` |
| is_enabled | true |
| connection_status | `reauthorization_required` |
| last_error_code | `190` (Meta: the token expired or was revoked) |

A row in that state means the token is dead, not that the setting is off. Turning
the setting off and on again does nothing; only a new round trip does.

## The four values the runtime must have

All four go on the **`zikr-admin`** Worker, not on `zikr`. That Worker is the one
that answers `/admin*` and `/api/admin*`, so it is the one that runs both
`/api/admin/social/facebook/connect` and `/api/admin/social/facebook/callback`.
Setting them on `zikr` changes nothing and is a good way to believe the work is
done when it is not.

| name | what it is | where it comes from |
| --- | --- | --- |
| `FACEBOOK_APP_ID` | `4638497193056423` | Meta app dashboard, Settings → Basic |
| `FACEBOOK_APP_SECRET` | the app secret, 32 hex characters | same screen, "App secret", revealed once |
| `FACEBOOK_PAGE_ID` | `993431613855177` | the Page the token is for; must match the row above |
| `FACEBOOK_GRAPH_API_VERSION` | `v26.0` unless Meta has moved it | the app dashboard's API version selector |

Set them as Worker secrets:

```bash
npx wrangler secret put FACEBOOK_APP_ID      -c wrangler.admin.jsonc
npx wrangler secret put FACEBOOK_APP_SECRET  -c wrangler.admin.jsonc
npx wrangler secret put FACEBOOK_PAGE_ID     -c wrangler.admin.jsonc
npx wrangler secret put FACEBOOK_GRAPH_API_VERSION -c wrangler.admin.jsonc
```

or through the Cloudflare dashboard's Settings → Variables for the `zikr-admin`
Worker. A secret can be written but never read back, so record it in the vault
entry named `Facebook app (Meta) — Zikr Media Official` at the same time; the
vault is the only copy anyone will be able to compare later.

On 12 December 2026 none of the four existed on any Worker (`zikr`, `zikr-admin`,
`zikr-cron-trigger`) and none existed in the GitHub Actions secrets either. That
is the state that produces `configuration_missing`.

## The redirect URI

Exactly this, character for character:

```
https://zikrmediaofficial.dpdns.org/api/admin/social/facebook/callback
```

It is built in the code as `PRODUCTION_URL + "/api/admin/social/facebook/callback"`
(`src/app/api/admin/social/facebook/callback/route.ts`), and the Worker sets
`NEXT_PUBLIC_SITE_URL` to `https://zikrmediaofficial.dpdns.org`. Add it to the
app's **Valid OAuth Redirect URIs** under Facebook Login → Settings.

Do not add `zikrmediaofficial.vercel.app`. That project was deleted on
2026-12-09 and the host answers `404 DEPLOYMENT_NOT_FOUND`, so a round trip
through it never reaches the app.
## Profile creator-link OAuth (separate callback)

The profile page's **الحسابات المتصلة** cards use the creator OAuth routes,
not the admin routes above. The creator callback is a second redirect URI and
must also be allowlisted in Meta:

```
https://zikrmediaofficial.dpdns.org/api/social/publish/facebook/callback
```

Keep the existing admin callback URI as well:

```
https://zikrmediaofficial.dpdns.org/api/admin/social/facebook/callback
```

The profile route is served by the `zikr` Worker (not `zikr-admin`). Its
runtime already has `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET`, but a
Business-type Meta app also needs `FACEBOOK_LOGIN_CONFIG_ID` on this Worker
so the shared login builder sends `config_id` rather than the classic
`scope` parameter. The same configuration ID may remain on `zikr-admin`
for the admin flow. The identifier is available in Meta's Login Configuration
settings; it is not the app ID or app secret.

Set `FACEBOOK_LOGIN_CONFIG_ID` as a secret binding on `zikr` when the
Meta app is configured for Business Login. Do not copy a blank value: if the
app uses classic Facebook Login, leave it unset and the code requests the
approved page scopes instead.


## The order

1. **Values first.** Set the four Worker secrets above and let the deploy settle.
   If they are missing, nothing later in this list can work.
2. **One OAuth round trip.** Sign in to the admin, open **مركز النشر**, press
   **ربط/تجديد Facebook**, sign in to Meta, choose the account that manages the
   Page, and approve `pages_show_list`, `pages_read_engagement` and
   `pages_manage_posts` (`read_insights` is optional and only feeds Reels
   insights).
3. **Verify the row, not the page.** The success screen is not proof. Read the
   credential row and confirm `connection_status` is `connected`, `page_id` is
   `993431613855177`, and `last_error_code` is null. Then press **اختبار الاتصال**
   in the admin and confirm the card reads **متصل — النشر التلقائي مفعّل**.
4. **Verify one publish.** The first scheduled slot after that should show a
   Facebook attempt in the row's platform results, not only the defaulted target
   metadata.

## What each failure looks like

| what you see | where it comes from | what it means |
| --- | --- | --- |
| admin card "الصفحة غير مربوطة", `configuration_missing` after pressing connect | callback route, before any Meta call | `FACEBOOK_APP_ID` or `FACEBOOK_APP_SECRET` is empty in the runtime. Check the Worker, not the vault. |
| `redirect_uri_mismatch` | Meta, before the callback | the URI in the app does not match the one the app sent. Compare against the exact string above, including the scheme and no trailing slash. |
| `oauth_failed` | callback route, after the code exchange | the exchange was refused. Today this message names nothing; see the defect below. The usual causes are a wrong app secret, a code already used, or a redirect URI that differs by a character. |
| `permission_missing` | callback route, after reading `/me/permissions` or the Page tasks | the permissions were not all approved, or the signed-in identity does not manage the Page with a publishing task (`CREATE_CONTENT`, `PROFILE_PLUS_CREATE_CONTENT`, `PROFILE_PLUS_FULL_CONTROL`). |
| `page_not_found` | callback route, Page lookup | the identity can see no Page with the configured `FACEBOOK_PAGE_ID`. Either the id is wrong or the identity does not administer it. |
| `reauthorization_required` on the card after a successful round trip | the credential row, error 190 | the token that was just stored is already invalid, which usually means the app secret used at the exchange belonged to a different app than the one that issued the token. |
| a passkey or device-confirmation screen during the Meta sign-in | Meta, at login | the login is not the problem; the device is being asked to confirm. A human with the device finishes it. Do not fight it. |

## Known defect: `oauth_failed` names nothing

When the code exchange is refused, the callback returns the generic
`oauth_failed`, so the admin reads "فشل تفويض Facebook. تحقق من إعدادات تطبيق Meta"
and has no way to tell an invalid client secret from a reused code or a redirect
mismatch. Meta's own error body says which (`error.code = 1`,
"Error validating client secret"). The route should map that case to its own
status, and the admin screen should say the app secret is the problem. Tracked
separately from this runbook; until it lands, read the Worker logs for the
exchange response rather than trusting the screen.

## What not to conclude

A green deploy, a saved credential in the vault, or a successful sign-in to the
Meta console are all consistent with a connection that still cannot publish.
Only the credential row's `connection_status`, the admin's connection test, and a
real publish attempt tell you the truth.
