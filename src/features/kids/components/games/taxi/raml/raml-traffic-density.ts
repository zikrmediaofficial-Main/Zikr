/**
 * How much traffic a street carries.
 *
 * Measured on production 91d6038d with the scene's own street(60) - cars ahead
 * within 60 m and 14 m to the side of the car - the player's own street held ONE
 * car at the spawn, 55.7 m away and 6.9 m to the side, and none at all after
 * twenty seconds of driving. Forty cars existed in the scene; they were spread
 * over every road within 140 m, so almost none of them were on the road under the
 * wheels. A count of what exists is not a count of what a player sees.
 *
 * So the spacing is the lever, not the total. A car every 32 m of road put three
 * cars on a hundred-metre street, most of them behind the camera or past the
 * junction; a car every 16 m puts six there, which is what a busy Alexandria
 * street looks like at sixty metres of view.
 *
 * The total cap rises with it, because the spacing is per road and the cap is
 * across the city: 40 would have been spent on the first few roads nearest the
 * player and left the rest empty. 110 keeps the same per-road spacing on the
 * roads that are in sight without making every road in the chunk busy.
 *
 * Both numbers are guesses until the deployed build is read again with the same
 * instrument, and the reading that decides them is cars in view at the spawn and
 * after twenty seconds of driving - not the total.
 */

/** Metres of road per car. */
export const CAR_SPACING_METRES = 16;

/** Most cars the street population will hold across the whole chunk. */
export const CAR_BUDGET = 110;

/**
 * Cars to place on a road of this length, given how much of the budget is left.
 *
 * A road always gets at least one car if any budget remains, because an empty
 * side street beside a busy one reads as unfinished; and it never takes more than
 * the budget allows, because the budget is what keeps the frame affordable.
 */
export function carsForRoad(length: number, remaining: number, spacing: number = CAR_SPACING_METRES): number {
  if (remaining <= 0) return 0;
  const road = Math.max(0, length);
  const wanted = Math.max(1, Math.round(road / Math.max(1, spacing)));
  return Math.min(wanted, remaining);
}
