/**
 * Types for source-code.mjs.
 *
 * The module is plain JavaScript so the .mjs guards can import it under node without a loader, and
 * the .ts guards import it too. Without this declaration those imports are an implicit any, and a
 * test file that typechecks by being untyped is the same class of problem the stripper itself fixes:
 * a check that passes because nothing was read.
 */
export function stripComments(source: string): string;
export function stripSqlComments(source: string): string;
export function stripYamlComments(source: string): string;
export function stripCommentsForFile(path: string, source: string): string;
