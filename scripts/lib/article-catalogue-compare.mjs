/**
 * The comparison the build makes between the catalogue it generated and the database's own count.
 *
 * Two reads, not one. The catalogue is built from the rows the build pages through; the numbers it
 * is compared against are asked for separately, as counts the database computes for itself. A
 * generator that drops a page, mistakes a null shelf for a missing one, or reads the wrong table
 * therefore stops the build instead of shipping a catalogue that is quietly short - which is how a
 * taxonomy can look complete on the page and be wrong in the rows.
 *
 * Every value is checked for being a count before it is compared. A read that returned nothing
 * parseable is not "zero articles": it is an instrument that did not measure, and the build stops.
 */

const isCount = (value) => Number.isInteger(value) && value >= 0;

const isCountMap = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Problems, as sentences naming both numbers. An empty list means the two agree.
 */
export function compareCatalogueToDatabase(database, catalogue) {
  const problems = [];

  for (const [label, side] of [["database", database], ["catalogue", catalogue]]) {
    if (!isCount(side?.published)) {
      problems.push(`${label}: the published count is not a number (${JSON.stringify(side?.published)})`);
    }
    if (!isCountMap(side?.byShelf)) {
      problems.push(`${label}: the per-shelf counts are missing`);
      continue;
    }
    for (const [shelf, count] of Object.entries(side.byShelf)) {
      if (!isCount(count)) {
        problems.push(`${label}: the count for shelf ${shelf} is not a number (${JSON.stringify(count)})`);
      }
    }
  }
  if (problems.length > 0) return problems;

  if (database.published !== catalogue.published) {
    problems.push(`published articles: the database counts ${database.published}, the catalogue holds ${catalogue.published}`);
  }

  const shelves = [...new Set([...Object.keys(database.byShelf), ...Object.keys(catalogue.byShelf)])].sort();
  for (const shelf of shelves) {
    const fromDatabase = database.byShelf[shelf] ?? 0;
    const fromCatalogue = catalogue.byShelf[shelf] ?? 0;
    if (fromDatabase !== fromCatalogue) {
      problems.push(`shelf ${shelf}: the database counts ${fromDatabase}, the catalogue holds ${fromCatalogue}`);
    }
  }

  const unshelvedDatabase = database.unshelved ?? 0;
  const unshelvedCatalogue = catalogue.unshelved ?? 0;
  if (unshelvedDatabase !== unshelvedCatalogue) {
    problems.push(`unshelved articles: the database counts ${unshelvedDatabase}, the catalogue holds ${unshelvedCatalogue}`);
  }

  // A database that answers 175 in total and accounts for 160 by shelf has told us its own count is
  // incomplete, and a comparison against it would pass while measuring nothing.
  const accountedFor =
    Object.values(database.byShelf).reduce((sum, count) => sum + count, 0) + unshelvedDatabase;
  if (accountedFor !== database.published) {
    problems.push(
      `the database's own counts do not add up: ${database.published} published in total, but ${accountedFor} across the shelves and the unshelved`,
    );
  }

  return problems;
}
