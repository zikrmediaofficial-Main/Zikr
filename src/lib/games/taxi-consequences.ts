/**
 * What a mistake costs, in one table.
 *
 * The ride is for children, so every mistake ends in money and time, never in
 * anyone getting hurt: a ticket comes off the fare, points come off the licence,
 * and a suspension costs two shifts of watching other taxis work. The numbers
 * live here so they can be tuned without touching the engine, and the engine
 * reads them the way it reads the rest of the rules.
 *
 * تصالح is the official window discount, not a payment to an officer: the ticket
 * can be settled at half price inside forty-eight in-game hours, and what it
 * really costs is the queue, which is time the player could have spent earning.
 * That is deliberate. A game for children does not teach that cash handed to a
 * policeman makes a ticket disappear, however common that is in life.
 */

export type TicketKind =
  | "kerb" // clipped the kerb
  | "red-light"
  | "wrong-lane"
  | "passenger-shaken"
  | "collision";

export type TicketRule = {
  ar: string;
  en: string;
  /** Egyptian pounds, in game money. */
  fine: number;
  /** Licence points. */
  points: number;
  /** A serious ticket cannot be settled at the window. */
  serious: boolean;
};

export const TICKET_TABLE: Record<TicketKind, TicketRule> = {
  kerb: { ar: "خبط الرصيف", en: "Clipped the kerb", fine: 120, points: 0, serious: false },
  "wrong-lane": { ar: "حارة غلط", en: "Wrong lane", fine: 180, points: 1, serious: false },
  "red-light": { ar: "إشارة حمراء", en: "Went through a red", fine: 450, points: 3, serious: true },
  "passenger-shaken": { ar: "شكوى راكب", en: "A passenger complained", fine: 300, points: 2, serious: true },
  collision: { ar: "خبطة", en: "A knock", fine: 600, points: 3, serious: true },
};

/** Twelve points and the licence goes. Nine and the dispatcher warns. */
export const POINTS_LIMIT = 12;
export const POINTS_WARN = 9;
/** A suspension is measured in shifts, not in seconds. */
export const SUSPENSION_SHIFTS = 2;
/** Settling at the window costs half, and the queue costs a shift's earnings. */
export const SETTLE_WINDOW_HOURS = 48;
export const SETTLE_DISCOUNT = 0.5;
export const SETTLE_QUEUE_HOURS = 3;

export type Ticket = {
  kind: TicketKind;
  fine: number;
  points: number;
  /** In-game hours since the shift began, so a settle window can be checked. */
  issuedAt: number;
  settled: boolean;
};

export function issueTicket(kind: TicketKind, issuedAt: number): Ticket {
  const rule = TICKET_TABLE[kind];
  return { kind, fine: rule.fine, points: rule.points, issuedAt, settled: false };
}

export type Settlement = {
  /** What the player pays now. */
  amount: number;
  /** Hours of standing in the queue. */
  queueHours: number;
  /** Why it was refused, when it was. */
  refused: null | "serious" | "expired" | "already-settled";
};

/**
 * Settle a ticket at the traffic window, at half price, inside the window.
 * Serious tickets are refused: a knock or a complaint is not a parking matter.
 */
export function settleTicket(ticket: Ticket, nowHours: number): Settlement {
  if (ticket.settled) return { amount: 0, queueHours: 0, refused: "already-settled" };
  if (TICKET_TABLE[ticket.kind].serious) return { amount: 0, queueHours: 0, refused: "serious" };
  if (nowHours - ticket.issuedAt > SETTLE_WINDOW_HOURS) return { amount: 0, queueHours: 0, refused: "expired" };
  return {
    amount: Math.round(ticket.fine * SETTLE_DISCOUNT),
    queueHours: SETTLE_QUEUE_HOURS,
    refused: null,
  };
}

export type Licence = {
  points: number;
  /** True once the dispatcher has had the conversation. */
  warned: boolean;
  /** Shifts left with the taxi parked. */
  suspendedShifts: number;
};

export function licenceAfter(licence: Licence, ticket: Ticket): Licence {
  const points = licence.points + ticket.points;
  if (points >= POINTS_LIMIT) {
    return { points: 0, warned: false, suspendedShifts: SUSPENSION_SHIFTS };
  }
  return { points, warned: points >= POINTS_WARN, suspendedShifts: licence.suspendedShifts };
}

/** Points never clear inside a shift; a clean shift clears one. */
export function pointsAfterCleanShift(licence: Licence): Licence {
  if (licence.suspendedShifts > 0) {
    return { ...licence, suspendedShifts: licence.suspendedShifts - 1 };
  }
  return { ...licence, points: Math.max(0, licence.points - 1), warned: false };
}

export type Payout = {
  /** What the fare was. */
  fare: number;
  /** Tickets taken at the kerb, before the money changes hands. */
  tickets: number;
  /** What the player is left with. Negative is a debt, and it stays visible. */
  net: number;
};

export function payFare(fare: number, tickets: number[]): Payout {
  const owed = tickets.reduce((sum, amount) => sum + amount, 0);
  return { fare, tickets: owed, net: fare - owed };
}

/**
 * Reputation, zero to five stars, moving on every ride. Stars decide which
 * fares appear: five opens the airport run and the long Corniche fares, under
 * three leaves short cheap runs.
 */
export function reputationAfter(input: {
  stars: number;
  onTime: boolean;
  tickets: number;
  /** The passenger's mood at drop-off, -1 to 1. */
  mood: number;
}): number {
  let delta = input.onTime ? 0.25 : -0.2;
  delta -= input.tickets * 0.35;
  delta += input.mood * 0.2;
  return Math.max(0, Math.min(5, Math.round((input.stars + delta) * 100) / 100));
}

/** Five stars is the airport run; under three is short runs only. */
export function faresUnlocked(stars: number): "long" | "short" {
  return stars >= 4 ? "long" : "short";
}
