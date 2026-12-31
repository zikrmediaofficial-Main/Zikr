/**
 * Does this master still resolve?
 *
 * Fetch the first kilobyte and say what that proved. 200 and 206 mean the master is there. 404 and 410
 * mean it is gone. A hostname that does not resolve means the same - the row points at a project that
 * no longer exists, which is one of the dead rows in the 31 December sweep. Everything else (timeout,
 * 5xx, connection reset) is "unknown": a caller refuses rather than guessing, because guessing here
 * deletes or re-queues a working film's record.
 *
 * It lives here rather than inside one job because two jobs now ask the same question - the rebuild
 * that flips a dead master back to pending, and the requeue that refuses to send a film with no
 * resolvable master back into the publisher. Two copies of this rule would drift, and the drift would
 * be silent: one would call a row dead while the other called it live.
 */
import type { MasterProbe } from "./dead-master-rebuild-policy";

export type ProbeResult = {
  verdict: MasterProbe;
  /** What kind of answer produced it, and the status, so the marker can carry the evidence. */
  outcome: "http" | "dns";
  status: number | null;
};

export async function probeMaster(url: string): Promise<ProbeResult> {
  try {
    const response = await fetch(url, {
      headers: { Range: "bytes=0-1023" },
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 200 || response.status === 206) return { verdict: "live", outcome: "http", status: response.status };
    if (response.status === 404 || response.status === 410) return { verdict: "dead", outcome: "http", status: response.status };
    return { verdict: "unknown", outcome: "http", status: response.status };
  } catch (error) {
    const cause = (error as { cause?: { code?: string } })?.cause;
    // ENOTFOUND only. EAI_AGAIN is "temporary failure in name resolution" - a resolver blip, not a host
    // that has gone - and this function's whole job is to refuse what it cannot prove. Treating a
    // temporary DNS failure as death would clear the master of every row in a batch at once, on the same
    // bad minute of network, which is the failure this tool exists to prevent.
    if (cause?.code === "ENOTFOUND") return { verdict: "dead", outcome: "dns", status: null };
    return { verdict: "unknown", outcome: "dns", status: null };
  }
}
