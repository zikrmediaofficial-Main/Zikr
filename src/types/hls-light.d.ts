/**
 * hls.js exposes its light build at the `hls.js/light` subpath and ships types only
 * for the root entry, so the light import is typed by pointing at those types.
 * The bundler resolves the subpath, which is the light build; TypeScript reads the
 * same declarations as the full one, which describe the same API.
 */
declare module "hls.js/light" {
  export { default } from "hls.js";
  export * from "hls.js";
}
