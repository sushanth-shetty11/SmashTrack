import { z } from "zod";

const sessionStatusSchema = z.enum(["scheduled", "active", "completed", "cancelled"]);
export type SessionStatus = z.infer<typeof sessionStatusSchema>;
const sessionWorkflowStepSchema = z.enum(["players", "teams", "match_setup", "result", "next_match", "summary"]);
export type SessionWorkflowStep = z.infer<typeof sessionWorkflowStepSchema>;
export const matchFormatSchema = z.enum(["1v1", "2v2"]);
export type MatchFormat = z.infer<typeof matchFormatSchema>;

const draftBettingPairSchema = z.object({
  id: z.string().uuid(),
  playerAId: z.string().uuid(),
  playerBId: z.string().uuid(),
  amountPaise: z.number().int().nonnegative(),
}).refine((pair) => pair.playerAId !== pair.playerBId, "A player cannot bet against themselves.");

export const sessionSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().max(80),
  sessionDate: z.string().date(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  courtCostPaise: z.number().int().nonnegative(),
  bookedByPlayerId: z.string().uuid(),
  defaultBetPaise: z.number().int().nonnegative(),
  status: sessionStatusSchema,
  summaryCode: z.string().trim().min(4).max(16).optional(),
  playerIds: z.array(z.string().uuid()).min(1).refine((ids) => new Set(ids).size === ids.length, "Session players must be unique."),
  playersConfirmed: z.boolean().default(false),
  workflowStep: sessionWorkflowStepSchema.default("players"),
  lastMatchFormat: matchFormatSchema.optional(),
  draftTeamAPlayerIds: z.array(z.string().uuid()).max(2).default([]),
  draftTeamBPlayerIds: z.array(z.string().uuid()).max(2).default([]),
  draftBettingPairs: z.array(draftBettingPairSchema).max(2).default([]),
  courtPayments: z.array(z.object({
    id: z.string().uuid(),
    fromPlayerId: z.string().uuid(),
    toPlayerId: z.string().uuid(),
    amountPaise: z.number().int().positive(),
    createdAt: z.string().datetime({ offset: true }),
  })),
  createdAt: z.string().datetime({ offset: true }),
}).refine((session) => session.playerIds.includes(session.bookedByPlayerId), {
  message: "The person who booked the court must be attending.",
  path: ["bookedByPlayerId"],
}).refine((session) => session.courtPayments.every((payment) =>
  session.playerIds.includes(payment.fromPlayerId)
  && payment.toPlayerId === session.bookedByPlayerId
  && payment.fromPlayerId !== payment.toPlayerId), {
  message: "Court payments must be from an attending player to the court booker.",
  path: ["courtPayments"],
});

export const sessionsSchema = z.array(sessionSchema);
export type BadmintonSession = z.infer<typeof sessionSchema>;

export function canDeleteSession(
  session: { status: SessionStatus; courtPayments: readonly unknown[] },
  matchCount: number,
): boolean {
  return (session.status === "scheduled" || session.status === "cancelled")
    && matchCount === 0
    && session.courtPayments.length === 0;
}

export function splitCourtCost(totalPaise: number, playerIds: string[]): Record<string, number> {
  if (!Number.isSafeInteger(totalPaise) || totalPaise < 0) {
    throw new RangeError("Court cost must be a non-negative whole number of paise.");
  }
  if (playerIds.length === 0 || new Set(playerIds).size !== playerIds.length) {
    throw new RangeError("Court cost requires at least one unique attending player.");
  }

  const baseShare = Math.floor(totalPaise / playerIds.length);
  const remainder = totalPaise % playerIds.length;
  // Match PostgreSQL `row_number() over (order by sp.player_id)` ASCII/UUID order so UI shares match DB triggers.
  const orderedIds = [...playerIds].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return Object.fromEntries(
    orderedIds.map((playerId, index) => [playerId, baseShare + (index < remainder ? 1 : 0)]),
  );
}

export function parseRupeesToPaise(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const rupees = Number(match[1]);
  const paise = Number((match[2] ?? "").padEnd(2, "0"));
  const total = rupees * 100 + paise;
  return Number.isSafeInteger(total) ? total : null;
}

const inrZeroDecimals = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const inrTwoDecimals = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const sessionDateFormatter = new Intl.DateTimeFormat("en", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function formatPaise(amountPaise: number): string {
  const formatter = amountPaise % 100 === 0 ? inrZeroDecimals : inrTwoDecimals;
  return formatter.format(amountPaise / 100);
}

/** Format paise as a fixed two-decimal rupee string for controlled text inputs. */
export function paiseToRupeeInput(amountPaise: number): string {
  return `${Math.floor(amountPaise / 100)}.${String(amountPaise % 100).padStart(2, "0")}`;
}

/** Format an ISO YYYY-MM-DD session date for display in session headers. */
export function formatSessionDate(sessionDate: string): string {
  return sessionDateFormatter.format(new Date(`${sessionDate}T00:00:00`));
}

/** Return today's local calendar date as YYYY-MM-DD for date inputs. */
export function localDateInputValue(): string {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

const summaryCodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Generate an easy-to-read 8-character uppercase share code for a session summary. */
export function generateSummaryCode(length = 8): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => summaryCodeAlphabet[byte % summaryCodeAlphabet.length]).join("");
}

/** Format 24-hour HH:MM string into readable 12-hour time (e.g. 19:00 -> 7:00 PM). */
export function formatTime12h(time24: string): string {
  const [hoursRaw, minutesRaw] = time24.split(":").map(Number);
  if (!Number.isFinite(hoursRaw) || !Number.isFinite(minutesRaw)) return time24;
  const period = hoursRaw >= 12 ? "PM" : "AM";
  const hour12 = hoursRaw % 12 || 12;
  return `${hour12}:${String(minutesRaw).padStart(2, "0")} ${period}`;
}

const shortSessionDateFormatter = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
});

/** Auto-generate a concise session name from short date, time-of-day, and start time. */
export function buildDefaultSessionName(sessionDate: string, startTime: string): string {
  const [hoursRaw] = startTime.split(":").map(Number);
  const hour = Number.isFinite(hoursRaw) ? hoursRaw : 19;
  const partOfDay = hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";
  const shortDate = shortSessionDateFormatter.format(new Date(`${sessionDate}T00:00:00`));
  return `${shortDate} · ${partOfDay} ${formatTime12h(startTime)}`;
}

/** Shift endTime to preserve the previous session duration when startTime changes. */
export function shiftEndTimePreservingDuration(
  prevStart: string,
  prevEnd: string,
  nextStart: string,
): string {
  const toMins = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
  };
  const s1 = toMins(prevStart);
  const e1 = toMins(prevEnd);
  const s2 = toMins(nextStart);
  if (s2 === null) return prevEnd;
  const duration = s1 !== null && e1 !== null && e1 > s1 ? e1 - s1 : 120;
  const nextEnd = Math.min(23 * 60 + 59, s2 + duration);
  return `${String(Math.floor(nextEnd / 60)).padStart(2, "0")}:${String(nextEnd % 60).padStart(2, "0")}`;
}
