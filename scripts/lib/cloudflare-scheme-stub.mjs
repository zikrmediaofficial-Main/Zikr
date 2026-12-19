/**
 * A node loader hook that resolves `cloudflare:*` to an empty module.
 *
 * The deploy imports its own built Worker in node to prove the bundle evaluates. The bundle imports
 * `cloudflare:workers` and `cloudflare:sockets`, which node's ESM loader refuses with
 * ERR_UNSUPPORTED_ESM_URL_SCHEME before any of our code runs - so on the first real execution, on
 * 19 December, the guard failed every deploy with a resolution error that said nothing about the
 * Worker.
 *
 * Stubbing the scheme is what makes the guard mean what it claims: the rest of the bundle evaluates
 * for real, and a throw in our own module scope still surfaces. What it cannot catch is a defect
 * that lives inside workerd itself, and that is stated rather than implied.
 */
const STUB = new URL(
  "data:text/javascript," +
    encodeURIComponent(
      [
        "export class DurableObject {}",
        "export class WorkerEntrypoint {}",
        "export class WorkflowEntrypoint {}",
        "export const env = {};",
        "export const waitUntil = () => {};",
        "export const cache = { default: { match: async () => undefined, put: async () => undefined } };",
        "export const connect = () => { throw new Error('cloudflare:sockets is not available outside workerd'); };",
        "export default {};",
      ].join("\n"),
    ),
).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("cloudflare:")) {
    return { url: STUB, format: "module", shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
