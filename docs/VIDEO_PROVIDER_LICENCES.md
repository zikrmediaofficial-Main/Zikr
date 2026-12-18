# Visual provider licences

Written 16 December 2026. A licence fact that lives only in a conversation is not recorded, and
an unread licence behind a disabled flag is the thing someone switches on in a hurry six months
from now. Every provider this repository can route to gets a line here, with a source and a
reading date, or it does not get routed.

Read from the model cards themselves on 2026-12-16, not from memory.

| Provider | Model | Licence | Source | Commercial use |
| --- | --- | --- | --- | --- |
| `hf_wan` | Wan 2.2 T2V A14B | Apache-2.0 | https://huggingface.co/Wan-AI/Wan2.2-T2V-A14B (card metadata `license: apache-2.0`) | Permitted. Apache-2.0 grants commercial use, modification and redistribution, with the notice kept. |
| `hf_ltx_fast` | LTX-Video | **Other — a custom licence, not read** | https://huggingface.co/Lightricks/LTX-Video (card metadata `license: other`) | **Not established.** The card does not carry an open licence, and nobody here has read the custom terms. |
| `comfyui` | operator's local workflows | depends on the model the workflow loads | — | Not established per model. |
| `free_api` | third-party free endpoint | depends on the endpoint | — | Not established. |
| `hf_custom_1..5` | operator-supplied Spaces | controlled by the Space owner | — | Not established. |

## What this changes

- **Wan 2.2 is the only visual model whose commercial terms are settled**, and it is the only one
  with a measured result on this channel: 704x512, 1.9 s of clip from 8.7 s of work, no watermark.
- **LTX is removed rather than disabled.** Its licence is unread, and a second provider is worth
  nothing when the free GPU budget is about two clips a day.
- A provider whose licence is not established may be built and tested, but it may not be enabled
  on a channel that publishes commercially.

## The correction this file exists to make

`docs/VIDEO_PUBLISHING_GUIDE.md` used to say commercial terms are "controlled by the Space owner
and Hugging Face". That sentence reads as though the question were somebody else's and already
answered. For Wan 2.2 it is answered, by the Apache-2.0 grant. For LTX it was never answered at
all. The guide now points here instead of implying a settlement.

## Hugging Face quota, which is a cost rule rather than a licence rule

The free ZeroGPU quota is about five minutes of GPU a day. One LTX call reserved 120 s of it, so
even a working token bought two clips a day. A provider that reserves quota and returns nothing is
waste, which is why the flags were off in the first place. Any provider wired from here on carries
a budget pre-flight in the path before the call: a call is refused when the day's GPU time is
spent, not accepted and then failed.

## Removed, 2026-12-16

- **comfyui** — needed a GPU host and a workflow JSON this deployment has neither of, and had
  produced nothing. Its adapter, its flags and its secret-registry entries are gone.
- **free_api** — needed an endpoint it was never given, and had produced nothing. Its adapter,
  its allowlist and its flags are gone.
- **hf_ltx_fast** — see above: licence never read.

What remains that can produce a clip: `template` (FFmpeg) and `clip_library`. `hf_wan` is
licensed and proved but not yet wired into the router.
