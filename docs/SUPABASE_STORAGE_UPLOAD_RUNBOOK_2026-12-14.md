# Moving a private media file into Supabase Storage

Written 2026-12-14 after an attempt to move a 15,554,819-byte episode film into a private bucket
failed on network routing rather than on credentials. The four steps are short; the two host facts
below are the part that costs an hour to rediscover.

## The four steps

Never put the file in the repository (it is public) and never on a public file host. The object is
private, the link is signed and short-lived, and the object is deleted once its consumer has it.

```bash
REF=zqtssvlvmkkeeyqghqfk
KEY="$(cat /home/sandbox/.vault/<service-role-item>/password)"   # see the vault note below
U="https://$REF.supabase.co"
```

1. **List the buckets, and create a private one only if none fits.**

   ```bash
   curl -sS -H "Authorization: Bearer $KEY" -H "apikey: $KEY" "$U/storage/v1/bucket"
   curl -sS -X POST -H "Authorization: Bearer $KEY" -H "apikey: $KEY" \
     -H 'Content-Type: application/json' \
     -d '{"name":"film-intake","public":false}' "$U/storage/v1/bucket"
   ```

2. **Upload, and record what the server says it stored.**

   ```bash
   curl -sS -X POST -H "Authorization: Bearer $KEY" -H "apikey: $KEY" \
     -H 'Content-Type: video/mp4' -H 'x-upsert: false' \
     --data-binary @/downloads/<file>.mp4 \
     "$U/storage/v1/object/film-intake/<file>.mp4"
   ```

3. **Read the object back and compare size and SHA-256 with the local file.** Do not accept the
   upload response as proof; the response can succeed while the bytes differ, and a truncated
   upload is silent until playback.

   ```bash
   sha256sum /downloads/<file>.mp4
   curl -sS -H "Authorization: Bearer $KEY" -H "apikey: $KEY" \
     "$U/storage/v1/object/film-intake/<file>.mp4" -o /tmp/readback.mp4
   sha256sum /tmp/readback.mp4 && stat -c '%s' /tmp/readback.mp4
   ```

4. **Sign for thirty minutes and hand over only the URL.**

   ```bash
   curl -sS -X POST -H "Authorization: Bearer $KEY" -H "apikey: $KEY" \
     -H 'Content-Type: application/json' -d '{"expiresIn":1800}' \
     "$U/storage/v1/object/sign/film-intake/<file>.mp4"
   # -> {"signedURL":"/object/sign/film-intake/<file>.mp4?token=..."}; prefix with $U/storage/v1
   ```

   Delete the object after the consumer confirms it has the file, not before.

## Two host facts that will save the next person an hour

Both were observed on 2026-12-14 from a sandbox that reaches `api.supabase.com`, `github.com` and
another Supabase project (`rhrwdrqrmqsuoaujhwuo.supabase.co`, which answers 401) normally.

- **`zqtssvlvmkkeeyqghqfk.supabase.co` does not resolve at all** from that network. Three attempts,
  no answer, while other hosts resolve. It is not a general egress block.
- **`zqtssvlvmkkeeyqghqfk.storage.supabase.co` does resolve** (172.64.155.33) but answers
  **HTTP 400 "Project not specified"** to a correctly signed S3 request, and the API host answers the
  same 400 when forced with `curl --resolve`. That is Kong failing to map the Host header to a
  project, which means the request never reached the project's data plane.

If you see "Project not specified", the credential is not the problem and retrying will not help:
try a different network. The admin lane reached this project's PostgREST (it got a 404, not a DNS
failure) on the same day, so at least one lane's sandbox routes there.

There is no fallback through the control plane: `api.supabase.com` reaches the project for SQL, which
is how every read in `supabase/REMOTE_MIGRATION_LEDGER.md` was taken, but the Management API has no
object-upload endpoint and the service key does not authenticate there.

## Vault defect found while trying, 2026-12-14

Two Supabase secrets are stored, and only one of them can be copied into a sandbox.

| Vault item | `vault write-file` result |
|---|---|
| `Supabase secret API key - Zikr project (zqtssvlvmkkeeyqghqfk)` | Reports a path and creates the directory, but **never writes the password file**. Reproduced three times. The caller gets a path, `cat` fails, and the failure looks like the caller's mistake. |
| `Supabase service_role - Zikr new project` | Writes normally, 219 bytes. This is the item that works. |

A secret that silently materialises nothing is worse than one that refuses, because the caller
proceeds. Do not work around it by copying the value anywhere: if the first item is needed, the fix
belongs in the vault entry, not in a script.
