# Rights records in the repository

The register here is the canonical copy. The copy held in the project's files is retired and must
not be edited again: two copies of an authority drift, and a gate can only read the one in the
repository. The register records this itself, in `canonical_copy`.

## The two questions

The audio index answers two questions and never lets one stand in for the other.

1. **Is the object covered?** Decided by hash, against the masters and CC0 files the register
   knows. A hash match is evidence; a host name is not. The licence attaches to the recording.
2. **Is the venue permitted?** Two grants, kept apart. A **direct download** is permitted when the
   host is named by Quran Foundation's own documents - the Developer Terms section 3.1 and the FAQ
   - or when we hold a separate basis for it. A file **obtained through the Quran Foundation API**
   is permitted when the venue is one the API delivers from, because that grant travels with the
   content the API serves. That is why the API can serve Husary and Tablawi from
   `mirrors.quranicaudio.com`, a host the documents never name, without that host becoming a
   direct-download venue. The source record must say HOW the file was obtained, not only where it
   lives.

A file from a permitted venue that matches no known master is still unknown. A file that matches a
known master is covered whichever permitted venue delivered it.

## Regenerating

    node scripts/rights/build-rights-audio-index.mjs

Writes `rights-audio-index.json` beside this file. Commit it with any change to the register: the
index carries no state of its own, so a reviewer can check any entry against the register in one
step, and a stale index is a licence claim nobody made.

## Open questions this file does not settle

- `mirrors.quranicaudio.com` is permitted **only via the API**, and not as a direct-download venue.
  It is named in neither QF document; the API grant is what covers it, and a direct download from
  it is a different act with a different answer.
- `mp3quran.net` is named in neither document. An object from it is covered only if its hash
  matches a known master.
## The worked example the rule produces

`بدر` and `يونس`, re-enqueued today, are **refused**. Their audio is a mix, so the source file's
hash was never recorded and the venue is unrecorded. Both films are already published and the rule
applies forward, so nothing comes down; the next row that cannot name what it plays is refused
rather than published with a hope. That refusal is the rule working, not a side effect.

## Still open

- The Quran Foundation asset's single premise - that we are a registered Developer - is still
  unevidenced. Every QF-covered object inherits that.
