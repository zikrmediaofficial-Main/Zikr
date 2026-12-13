# Census findings that dissolved on measurement — 12 Dec 2026

The route census behind the defect programme was produced by a visual walk: one navigation
per route, findings read from the rendered page and, for text, from screenshots. That method
found real defects. It also produced findings that do not survive being measured on the
element itself.

Three of them, all closed as misreads on 12 December:

| Finding | What the census said | What the element measures |
| --- | --- | --- |
| `/prophets` card badge | all 25 cards read "7قسمًا قصصيًا", number glued to the word | `7 أقسام قصصية`, one space, 10px, rgb(199,168,107) at 0.9 on rgb(24,50,33) = **5.24:1** |
| `/en/kids/zikr-runner` hint | "dim brown-on-dark", unreadable | rgb(110,80,25) on rgb(244,236,223) = **6.35:1** at 14px, after starting the game |
| `/quran/1` action row | the control row sits under the viewport at 390 | card 674–971 on arrival, lower 204px below the fold; scrolling 204px brings its bottom edge to the bar's top edge, and the page's 80px bottom padding clears the bar at max scroll (content ends 764, bar top 767). Nothing is covered |

Two of the three were read at 11px from a screenshot. The third was a layout claim about a
fixed bar that only holds at one scroll position.

## The rule

**A census finding taken from a screenshot is a hypothesis until it is measured on the
rendered element.** For text: read the DOM node's `innerText`, computed `color` and
`background-color`, composite any alpha down to an opaque ancestor, and compute the ratio.
For layout: measure both boxes in the same moment and say which scroll position the claim
describes.

This is the same rule that withdrew الفانة → القناة and الاية → الآية from the walk on the
same day. It is not a criticism of the walk: a screenshot is how a defect is *found*. It is
how a finding is *confirmed* that has to change, and a finding that is not confirmed does
not get a branch.
