/**
 * Minimal typings for pngjs, which ships none. Only the synchronous decode the
 * poster-gate fixtures need is declared.
 */
declare module "pngjs" {
  export class PNG {
    width: number;
    height: number;
    data: Buffer;
    static sync: {
      read(buffer: Buffer): PNG;
    };
  }
}
