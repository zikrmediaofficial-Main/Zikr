/**
 * Whether the post-deploy smoke may judge a route for horizontal overflow.
 *
 * A document that did not answer 200 is not the page: it is the edge's or the Worker's error
 * document, and it carries none of this app's stylesheet to overflow. On 2026-12-17 a single
 * transient 503 on /settings produced two failures in one run, and the second named an element
 * (SMALL.heading-ray-id) that exists nowhere in this repository — an element name read off a
 * document nobody wrote. The status failure already covers the route, so the overflow judgement
 * is skipped and says why, rather than adding a second, unfindable red to one event.
 *
 * The 200 path is untouched: same measurement, same comparison, same numbers.
 */
export function judgeOverflow({ status, scrollWidth, clientWidth, viewport }) {
  if (status !== 200) {
    return {
      measured: false,
      failure: null,
      note: `not measured for overflow: the document answered ${status}, so this was not the page`,
    };
  }
  if (!(scrollWidth > clientWidth + 1)) return { measured: true, failure: null, note: null };
  return {
    measured: true,
    failure: `overflows horizontally at ${viewport}px (scrollWidth ${scrollWidth} > clientWidth ${clientWidth})`,
    note: null,
  };
}
