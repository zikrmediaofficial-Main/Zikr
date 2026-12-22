/**
 * Which addresses belong to the CI runner rather than to a reader.
 *
 * The error-rate report counts what a visitor experienced, so it has to leave out our own traffic.
 * It excluded a hand-written list of addresses and the zikr-warm user agent, and that list went
 * stale the moment the runner moved: on 2026-12-19 the deploy's egress was 20.84.151.66, which was
 * on no list, and the report called 25 of our own probe failures reader-facing - the table that
 * went out as "reader 503s" and was really our contrast sweeps and our load check answering 503 on
 * a cache the purge had just emptied.
 *
 * So the ranges are derived, not remembered. GitHub publishes the addresses its hosted runners use
 * at https://api.github.com/meta under "actions"; this module reads them and matches a request's
 * client IP against them. That covers a runner wherever it is moved to, which a literal cannot.
 *
 * What it does NOT cover, and the caller has to say so when it matters:
 *   - a SELF-HOSTED runner, whose address is nobody's to publish: it must still be named by hand
 *     in ERROR_OWN_ADDRESSES;
 *   - a runner on another provider, or a proxy in front of one, for the same reason;
 *   - an outage of api.github.com, when the ranges cannot be read at all. The caller decides what
 *     to do then; for a guard run, judging a rate against reader traffic that still contains a
 *     runner is worse than not judging at all.
 */

const META_URL = "https://api.github.com/meta";

/** An address as a value and a width, or null when it is not one. */
export function parseAddress(address) {
  if (typeof address !== "string") return null;
  const trimmed = address.trim();
  if (!trimmed) return null;
  if (trimmed.includes(":")) return parseV6(trimmed);
  return parseV4(trimmed);
}

function parseV4(address) {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  let value = 0n;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = (value << 8n) | BigInt(octet);
  }
  return { value, bits: 32 };
}

function parseV6(address) {
  // An IPv4-mapped address (::ffff:1.2.3.4) is the same host as its IPv4 form, and a range written
  // for IPv4 must match it. Unwrap before parsing rather than teaching every range about it.
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return parseV4(mapped[1]);

  const halves = address.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 ? (halves[1] ? halves[1].split(":") : []) : null;
  const groups = tail === null ? head : [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail];
  if (groups.length !== 8) return null;
  let value = 0n;
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
    value = (value << 16n) | BigInt(parseInt(group, 16));
  }
  return { value, bits: 128 };
}

/** Whether an address falls inside one CIDR ("4.175.0.0/16", "2603:1030::/32"). */
export function inCidr(address, cidr) {
  const parsed = parseAddress(address);
  if (!parsed) return false;
  const [network, widthText] = String(cidr).split("/");
  const width = Number(widthText);
  const base = parseAddress(network);
  if (!base || !Number.isInteger(width) || width < 0 || width > base.bits) return false;
  if (base.bits !== parsed.bits) return false;
  const shift = BigInt(base.bits - width);
  return parsed.value >> shift === base.value >> shift;
}

/** The runner ranges GitHub publishes, from a /meta response. */
export function runnerCidrsFromMeta(meta) {
  const ranges = meta?.actions;
  if (!Array.isArray(ranges)) {
    throw new Error('api.github.com/meta carried no "actions" ranges, so the runner cannot be told apart from a reader');
  }
  return ranges.filter((range) => typeof range === "string" && range.includes("/"));
}

/**
 * Read the runner ranges from GitHub. Throws when they cannot be read, so the caller can decide
 * whether a report without them is still worth printing.
 */
export async function fetchRunnerCidrs({ fetchImpl = fetch, url = META_URL, token = "" } = {}) {
  const response = await fetchImpl(url, {
    headers: { accept: "application/vnd.github+json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}, so the runner ranges are unknown`);
  return runnerCidrsFromMeta(await response.json());
}

/** A predicate over addresses, built once from the ranges. */
export function makeRunnerMatcher(cidrs) {
  const ranges = cidrs.filter((cidr) => typeof cidr === "string" && cidr.includes("/"));
  return (address) => {
    if (!address) return false;
    return ranges.some((cidr) => inCidr(address, cidr));
  };
}
