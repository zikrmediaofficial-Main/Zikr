# Rights records in the repository

The register here is the canonical copy. The copy held in the project's files is retired and must
not be edited again: two copies of an authority drift, and a gate can only read the one in the
repository. The register records this itself, in `canonical_copy`.

## The two questions

The audio index answers two questions and never lets one stand in for the other.

1. **Is the object covered?** Decided by hash, against the masters and CC0 files the register
   knows. A hash match is evidence; a host name is not. The licence attaches to the recording.
2. **Is the venue permitted?** Decided by Quran Foundation's own published documents - the
   Developer Terms section 3.1 and the FAQ - which name their audio hosts, plus any venue we hold
   a separate basis for. A venue is a delivery route, not a licence.

A file from a permitted venue that matches no known master is still unknown. A file that matches a
known master is covered whichever permitted venue delivered it.

## Regenerating

    node scripts/rights/build-rights-audio-index.mjs

Writes `rights-audio-index.json` beside this file. Commit it with any change to the register: the
index carries no state of its own, so a reviewer can check any entry against the register in one
step, and a stale index is a licence claim nobody made.

## Open questions this file does not settle

- `mirrors.quranicaudio.com` is where Quran Foundation's own API serves Husary and Tablawi, and it
  is named in neither QF document. Held not permitted until someone decides.
- `mp3quran.net` is named in neither document. An object from it is covered only if its hash
  matches a known master.
- The Quran Foundation asset's single premise - that we are a registered Developer - is still
  unevidenced. Every QF-covered object inherits that.
