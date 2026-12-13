/**
 * Resolve a route template such as "/kids/[slug]" against the params of the request.
 *
 * Kept in its own module with no imports so it can be tested directly: a route that passes a
 * pattern and inherits no metadata used to emit the pattern itself as its canonical, which told
 * search engines that every page of that route lived at one address that does not exist.
 *
 * A catch-all segment (`[...slug]`) arrives as an array and is joined back into a path.
 * A segment the request did not supply is left as written, so a missing param fails visibly in
 * the canonical rather than silently collapsing to the route's parent.
 */
export function resolveRouteTemplate(
  template: string,
  params: Record<string, string | string[] | undefined>,
): string {
  if (!template.includes("[")) return template;
  return template.replace(/\[(?:\.\.\.)?([^\]]+)\]/g, (whole, name: string) => {
    const value = params[name];
    if (Array.isArray(value)) return value.join("/");
    return typeof value === "string" && value ? value : whole;
  });
}
