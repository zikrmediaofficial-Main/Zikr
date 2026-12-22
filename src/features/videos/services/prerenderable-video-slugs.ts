/**
 * The published slugs whose detail page will actually render.
 *
 * A slug can be published and still not render. The slug list applies two rules - published, and
 * not hidden by siteHidden - while the detail read applies three more: the audience check,
 * isPubliclyRenderableVideo (a row with nothing playable is refused), and the Kids fallback. A row
 * can pass the list and fail the detail.
 *
 * That gap reached the deploy on 2026-12-20. Seven published slugs were in the list, the build
 * prerendered /en/videos/<slug> for each of them, the render called notFound(), and Next wrote the
 * refusal into the asset layer - 21 documents that would have served that refusal from a file until
 * the next deploy. The prerendered-content guard refused the upload, which is the only reason the
 * site did not serve seven frozen 404s.
 *
 * So the params are the slugs the page resolves, not the slugs the table claims. A slug that does
 * not resolve stays out of the prerender and renders on demand, where it answers 404 against the
 * current data instead of a file that cannot heal.
 *
 * A read that fails and a row that does not render both look like null to the resolver. That
 * asymmetry is deliberate and it points the safe way: a failed read costs a prerendered page, never
 * a wrong file. The caller takes a failure mark before the list and drops the whole route when a
 * read failed, so a build that cannot see the database still prerenders nothing.
 *
 * The resolver is injected so the rule can be tested without a database.
 */
export async function selectRenderableVideoSlugs(
  entries: { slug: string }[],
  resolve: (slug: string) => Promise<unknown>,
): Promise<{ slugs: { slug: string }[]; refused: string[] }> {
  const slugs: { slug: string }[] = [];
  const refused: string[] = [];
  for (const entry of entries) {
    const video = await resolve(entry.slug);
    if (video) slugs.push(entry);
    else refused.push(entry.slug);
  }
  return { slugs, refused };
}
