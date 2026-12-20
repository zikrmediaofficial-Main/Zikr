/**
 * The loop: a day of fares, what they pay, what they cost, and what the day
 * reports.
 *
 * Everything here is pure, for the same reason the drive is: a number a player
 * is shown has to be a number the rules produced, and a rule that can only be
 * checked by playing is a rule nobody checks. The scene reads these functions;
 * it does not decide anything about money.
 *
 * The plan's loop, in its own five steps: استلم، وصّل، اقبض، اصرف، طوّر - then
 * «8-12 مهمة في اليوم، وتقرير في الآخر: فلوس، دقة، حوادث، نجوم».
 */

export type MissionFamily = "ride" | "urgent" | "cargo" | "family" | "risk";

export const MISSION_FAMILIES: Array<{ id: MissionFamily; ar: string; en: string; pays: number; costs: number }> = [
  { id: "ride", ar: "مشوار", en: "A fare", pays: 1, costs: 1 },
  { id: "urgent", ar: "مستعجل", en: "In a hurry", pays: 1.45, costs: 1.2 },
  { id: "cargo", ar: "حمولة", en: "Cargo", pays: 1.3, costs: 1.35 },
  { id: "family", ar: "عيلة ومناسبة", en: "Family and occasion", pays: 1.6, costs: 1.1 },
  { id: "risk", ar: "خطر", en: "Risk", pays: 2.1, costs: 1.8 },
];

export type District = {
  id: string;
  ar: string;
  en: string;
  /** Built districts have real map data; the rest are named in the plan only. */
  built: boolean;
};

/** The plan's twelve, in the order the map grows. */
export const DISTRICTS: District[] = [
  { id: "raml", ar: "محطة الرمل", en: "Raml Station", built: true },
  { id: "manshiya", ar: "المنشية", en: "Manshiya", built: false },
  { id: "anfushi", ar: "الأنفوشي وبحري", en: "Anfushi and Bahari", built: false },
  { id: "shatbi", ar: "الشاطبي", en: "Shatbi", built: false },
  { id: "bibliotheca", ar: "مكتبة الإسكندرية", en: "Bibliotheca Alexandrina", built: false },
  { id: "campchezar", ar: "كامب شيزار", en: "Camp Chezar", built: false },
  { id: "ibrahimiya", ar: "الإبراهيمية", en: "Ibrahimiya", built: false },
  { id: "stanley", ar: "كوبري ستانلي", en: "Stanley Bridge", built: false },
  { id: "sidigaber", ar: "سيدي جابر", en: "Sidi Gaber", built: false },
  { id: "misr", ar: "محرم بك ومحطة مصر", en: "Moharam Bek and Misr Station", built: false },
  { id: "karmouz", ar: "كرموز", en: "Karmouz", built: false },
  { id: "agami", ar: "العجمي", en: "Agami", built: false },
];

export type Mission = {
  id: string;
  district: string;
  family: MissionFamily;
  /** Named places, read from the map, never typed into a component. */
  from: string;
  to: string;
  /** Metres, straight line; the fare is priced on it. */
  distance: number;
  /** Seconds the passenger will accept before the fare starts to suffer. */
  budget: number;
};

export type Economy = {
  /** Money the player has. */
  cash: number;
  /** Litres, 0-100 in percent for the HUD. */
  fuel: number;
  /** Body damage, 0-100. */
  damage: number;
  /** Which car in the ladder. */
  car: number;
  /** Fares delivered today. */
  delivered: number;
  /** Fares the day asks for. */
  target: number;
  /** Money taken today, before costs. */
  taken: number;
  /** Money spent today. */
  spent: number;
  accidents: number;
};

export const CAR_LADDER = [
  { ar: "فيات 128", en: "Fiat 128", price: 0, speed: 0.86, tank: 0.9 },
  { ar: "لادا 2107", en: "Lada 2107", price: 2400, speed: 0.94, tank: 1 },
  { ar: "بيجو 504", en: "Peugeot 504", price: 6200, speed: 1.05, tank: 1.15 },
  { ar: "هيونداي فيرنا", en: "Hyundai Verna", price: 14500, speed: 1.18, tank: 1.3 },
] as const;

export const PRICES = {
  /** Per metre, before the family multiplier. */
  perMetre: 0.42,
  /** The flag fall: what the meter reads when the door shuts. */
  flagFall: 8,
  /** A tip that shrinks with every second over the budget. */
  tipBase: 14,
  tipDecay: 0.35,
  /** Fuel, per percent of tank. */
  fuelPerPercent: 3.2,
  /** Repair, per point of damage. */
  repairPerPoint: 11,
  /** What a day of fuel costs before any driving. */
  dayFuel: 60,
} as const;

export function fareFor(mission: Mission, seconds: number, family: MissionFamily): { base: number; tip: number; total: number } {
  const multiplier = MISSION_FAMILIES.find((entry) => entry.id === family)?.pays ?? 1;
  const base = Math.round((mission.distance * PRICES.perMetre + PRICES.flagFall) * multiplier);
  const over = Math.max(0, seconds - mission.budget);
  const tip = Math.max(0, Math.round(PRICES.tipBase * multiplier - over * PRICES.tipDecay));
  return { base, tip, total: base + tip };
}

/**
 * What the meter reads while the passenger is aboard.
 *
 * The fare is still priced on the trip the passenger asked for, so the meter
 * counts up to exactly that base and stops: the flag fall when the door shuts,
 * the distance the trip is priced on as the car covers it. Before this the
 * meter read base plus the whole tip from the moment of boarding and did not
 * move again, which looks like a broken meter even though the number was right.
 * The tip is still settled at the end, not counted here.
 */
export function meterFor(mission: Mission, metresDriven: number, family: MissionFamily): number {
  const multiplier = MISSION_FAMILIES.find((entry) => entry.id === family)?.pays ?? 1;
  const driven = Math.max(0, Math.min(metresDriven, mission.distance));
  return Math.round((driven * PRICES.perMetre + PRICES.flagFall) * multiplier);
}

export function startOfDay(target: number): Economy {
  return { cash: 0, fuel: 100, damage: 0, car: 0, delivered: 0, target, taken: 0, spent: 0, accidents: 0 };
}

/** The day's ask: the plan says 8-12 fares, more as the player improves. */
export function dayTarget(car: number, day: number): number {
  return Math.min(12, 8 + Math.floor((day + car) / 2));
}

export type Delivery = {
  economy: Economy;
  fare: number;
  fuelUsed: number;
  repairBill: number;
};

/**
 * One fare delivered. Fuel is spent per metre driven, damage is charged at the
 * workshop price, and the tip is what the clock took from it.
 */
export function deliver(
  economy: Economy,
  mission: Mission,
  seconds: number,
  metresDriven: number,
  damageTaken: number,
): Delivery {
  const { total } = fareFor(mission, seconds, mission.family);
  const tank = CAR_LADDER[Math.min(economy.car, CAR_LADDER.length - 1)].tank;
  const fuelUsed = (metresDriven / 1000) * (7 / tank);
  const repairBill = damageTaken > 0 ? Math.round(damageTaken * PRICES.repairPerPoint) : 0;
  return {
    economy: {
      ...economy,
      cash: economy.cash + total - repairBill,
      taken: economy.taken + total,
      spent: economy.spent + repairBill,
      fuel: Math.max(0, economy.fuel - fuelUsed),
      damage: Math.min(100, economy.damage + damageTaken),
      delivered: economy.delivered + 1,
      accidents: economy.accidents + (damageTaken > 0 ? 1 : 0),
    },
    fare: total,
    fuelUsed: Math.round(fuelUsed * 10) / 10,
    repairBill,
  };
}

/** Filling the tank, at the price the game shows. */
export function refuel(economy: Economy): Economy {
  const missing = 100 - economy.fuel;
  const bill = Math.round(missing * PRICES.fuelPerPercent);
  if (bill <= 0 || economy.cash < bill) return economy;
  return { ...economy, cash: economy.cash - bill, spent: economy.spent + bill, fuel: 100 };
}

/** Repairing, at the workshop price that rises with every accident. */
export function repair(economy: Economy): Economy {
  const bill = Math.round(economy.damage * PRICES.repairPerPoint);
  if (bill <= 0 || economy.cash < bill) return economy;
  return { ...economy, cash: economy.cash - bill, spent: economy.spent + bill, damage: 0 };
}

export function upgrade(economy: Economy): Economy {
  const next = CAR_LADDER[economy.car + 1];
  if (!next || economy.cash < next.price) return economy;
  return { ...economy, cash: economy.cash - next.price, spent: economy.spent + next.price, car: economy.car + 1 };
}

export type DayReport = {
  delivered: number;
  target: number;
  taken: number;
  spent: number;
  profit: number;
  accidents: number;
  /** Stars out of three, from the day's accuracy rather than from its size. */
  stars: number;
  complete: boolean;
};

export function reportOf(economy: Economy): DayReport {
  const complete = economy.delivered >= economy.target;
  const accuracy = economy.delivered === 0 ? 0 : 1 - economy.accidents / Math.max(1, economy.delivered);
  const stars = economy.delivered === 0 ? 0 : accuracy >= 0.95 ? 3 : accuracy >= 0.8 ? 2 : 1;
  return {
    delivered: economy.delivered,
    target: economy.target,
    taken: economy.taken,
    spent: economy.spent,
    profit: economy.taken - economy.spent,
    accidents: economy.accidents,
    stars,
    complete,
  };
}

/**
 * The missions that exist: one per built district per family, which is how the
 * plan's sixty is derived rather than typed. A district with no map data has no
 * missions, so the count can never claim more than the game can deliver.
 */
export function missionsFrom(places: Record<string, Array<{ name: string; distance: number }>>): Mission[] {
  const missions: Mission[] = [];
  for (const district of DISTRICTS) {
    if (!district.built) continue;
    const list = places[district.id] ?? [];
    for (const family of MISSION_FAMILIES) {
      const from = list[missions.length % Math.max(1, list.length)];
      const to = list[(missions.length + 1) % Math.max(1, list.length)];
      if (!from || !to || from.name === to.name) continue;
      missions.push({
        id: `${district.id}-${family.id}`,
        district: district.id,
        family: family.id,
        from: from.name,
        to: to.name,
        distance: Math.round((from.distance + to.distance) / 2),
        budget: Math.round(((from.distance + to.distance) / 2) / 7 + 25),
      });
    }
  }
  return missions;
}
