// Whether the film behind a library row still exists, and the three ways the label could lie.
//
// The audit lane found 85 percent of the published video masters gone and wrote the answer into the
// rows: masterState and masterCheckedAt. The risk in surfacing it is not the rendering, it is a
// label that reads "fine" for a row nobody has checked, or "fine" for a master that was checked a
// month ago and has been deleted since.

import assert from "node:assert/strict";
import {
  masterAllowsActions,
  masterLabelAr,
  readMasterMeasurement,
} from "../../src/features/admin/video-library/master-state";

// 1. An absent measurement is not a passing one.
{
  for (const absent of [undefined, null, {}, { masterState: null }, "alive", 42, []]) {
    const measurement = readMasterMeasurement(absent);
    assert.equal(
      measurement.state,
      "unchecked",
      `${JSON.stringify(absent)} must read as unchecked, not as alive - a row nobody measured is not a row that passed`,
    );
    assert.equal(measurement.checkedAt, null);
  }
  assert.equal(masterLabelAr(readMasterMeasurement({})), "لم يُفحص الأصل");
}

// 2. A state without a date is still shown without inventing one.
{
  const gone = readMasterMeasurement({ masterState: "gone" });
  assert.equal(gone.state, "gone");
  assert.equal(gone.checkedAt, null);
  assert.equal(masterLabelAr(gone), "الأصل مفقود");

  const alive = readMasterMeasurement({ masterState: "alive", masterCheckedAt: "2026-12-21T09:00:00Z" });
  assert.equal(alive.state, "alive");
  assert.equal(alive.checkedAt, "2026-12-21T09:00:00Z");
  assert.equal(
    masterLabelAr(alive),
    "الأصل موجود · فُحص 2026-12-21",
    "the date travels with the state, because a measurement without its date reads as a permanent property",
  );
}

// 3. A date that does not parse is reported as no date rather than as a date.
{
  const measurement = readMasterMeasurement({ masterState: "gone", masterCheckedAt: "last tuesday" });
  assert.equal(measurement.checkedAt, null);
  assert.equal(masterLabelAr(measurement), "الأصل مفقود");
}

// 4. An unrecognised state is unchecked, not the nearest of the two.
{
  const measurement = readMasterMeasurement({ masterState: "maybe", masterCheckedAt: "2026-12-21" });
  assert.equal(measurement.state, "unchecked");
  assert.equal(masterLabelAr(measurement), "لم يُفحص الأصل");
}

// 5. Case and whitespace do not make a state unreadable.
{
  assert.equal(readMasterMeasurement({ masterState: " GONE " }).state, "gone");
  assert.equal(readMasterMeasurement({ masterState: "Alive" }).state, "alive");
}

// 6. Only a gone master closes the row's actions.
{
  assert.equal(masterAllowsActions("gone"), false);
  assert.equal(masterAllowsActions("alive"), true);
  assert.equal(
    masterAllowsActions("unchecked"),
    true,
    "unchecked keeps its actions: nobody has shown the master is missing, and hiding them for every unmeasured row makes the library unusable the day the sweep has not run",
  );
}

console.log("video library master state: ok");
