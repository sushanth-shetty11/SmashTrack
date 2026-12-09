import { sessionsSchema, type BadmintonSession } from "@/lib/finance";
import { createLocalStore } from "@/lib/local-store";
import { matchesSchema, type MatchRecord } from "@/lib/matches";
import { playersSchema, type Player } from "@/lib/players";
import { bettingPaymentsSchema, type BettingPayment } from "@/lib/settlement";

export const playersStore = createLocalStore("smashtrack.players.v1", playersSchema, [] as Player[]);
export const sessionsStore = createLocalStore("smashtrack.sessions.v1", sessionsSchema, [] as BadmintonSession[]);
export const matchesStore = createLocalStore("smashtrack.matches.v1", matchesSchema, [] as MatchRecord[]);
export const bettingPaymentsStore = createLocalStore(
  "smashtrack.betting-payments.v1",
  bettingPaymentsSchema,
  [] as BettingPayment[],
);
