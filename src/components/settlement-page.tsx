"use client";

import { ArrowDownRight, ArrowRight, ArrowUpRight, BadgeIndianRupee, Check, CircleHelp, ShieldAlert, X } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import type { ToastTone } from "@/hooks/use-toast";
import { formatPaise, paiseToRupeeInput, parseRupeesToPaise, splitCourtCost, type BadmintonSession } from "@/lib/finance";
import { calculateBettingTransactions, type MatchRecord } from "@/lib/matches";
import type { Player } from "@/lib/players";
import {
  getBettingBalances,
  getBettingOutstandingPaise,
  getCourtObligations,
  getCourtSuggestions,
  getNetBettingSuggestions,
  type BettingPayment,
  type SuggestedPayment,
} from "@/lib/settlement";

export default function SettlementPage({
  canManage,
  sessions,
  matches,
  mode,
  players,
  bettingPayments,
  onGoToSessions,
  onRecordCourtPayment,
  onRecordBettingPayment,
  onNotify,
}: {
  canManage: boolean;
  sessions: BadmintonSession[];
  matches: MatchRecord[];
  mode: "local" | "supabase";
  players: Player[];
  bettingPayments: BettingPayment[];
  onGoToSessions: () => void;
  onRecordCourtPayment: (sessionId: string, fromPlayerId: string, amountPaise: number) => boolean | Promise<boolean>;
  onRecordBettingPayment: (fromPlayerId: string, toPlayerId: string, amountPaise: number) => boolean | Promise<boolean>;
  onNotify: (message: string, tone?: ToastTone) => void;
}) {
  const [paymentTarget, setPaymentTarget] = useState<{ kind: "court" | "betting"; sessionId?: string; from: string; to: string; amount: number } | null>(null);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");

  const playerMap = useMemo(
    () => new Map(players.map((player) => [player.id, player.name])),
    [players],
  );
  const activeSessions = useMemo(() => sessions.filter((session) => session.status !== "cancelled"), [sessions]);
  const courtObligations = useMemo(() => getCourtObligations(activeSessions), [activeSessions]);
  const bettingBalances = useMemo(() => getBettingBalances(matches, bettingPayments), [matches, bettingPayments]);
  const bettingSuggestions = useMemo(() => getNetBettingSuggestions(matches, bettingPayments), [matches, bettingPayments]);
  const courtOutstanding = courtObligations.reduce((sum, item) => sum + item.amountPaise, 0);
  const bettingOutstanding = getBettingOutstandingPaise(bettingBalances);
  const courtTotal = activeSessions.reduce((sum, session) => sum + session.courtCostPaise, 0);
  const bettingTransactionsCount = useMemo(
    () => matches.reduce((sum, match) => sum + calculateBettingTransactions(match).length, 0),
    [matches],
  );

  function playerName(id: string) {
    return playerMap.get(id) ?? "Removed player";
  }

  function openPayment(kind: "court" | "betting", payment: SuggestedPayment, sessionId?: string) {
    setPaymentTarget({ kind, sessionId, from: payment.fromPlayerId, to: payment.toPlayerId, amount: payment.amountPaise });
    setAmount(paiseToRupeeInput(payment.amountPaise));
    setError("");
  }

  async function savePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentTarget) return;
    const amountPaise = parseRupeesToPaise(amount);
    if (amountPaise === null || amountPaise <= 0 || amountPaise > paymentTarget.amount) {
      setError("Enter an amount above ₹0 and no greater than the suggested payment.");
      return;
    }
    const saved = paymentTarget.kind === "court" && paymentTarget.sessionId
      ? await onRecordCourtPayment(paymentTarget.sessionId, paymentTarget.from, amountPaise)
      : await onRecordBettingPayment(paymentTarget.from, paymentTarget.to, amountPaise);
    if (!saved) {
      setError("This payment could not be recorded. Refresh the balances and try again.");
      return;
    }
    onNotify(`${formatPaise(amountPaise)} payment recorded.`);
    setPaymentTarget(null);
  }

  const playerBalances = [...bettingBalances.entries()]
    .map(([playerId, balance]) => ({ playerId, balance }))
    .filter(({ balance }) => balance !== 0)
    .sort((a, b) => b.balance - a.balance);

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">GROUP MONEY, SEPARATED</p>
          <h1>SETTLEMENT</h1>
          <p>Court expenses and match payments are always tracked separately.</p>
        </div>
      </div>

      {mode === "local" && (
        <div className="local-notice" role="status">
          <ShieldAlert size={16} />
          <span><strong>Local development mode.</strong> Balances and confirmed payment entries are stored only in this browser.</span>
        </div>
      )}

      <section className="settlement-overview" aria-label="Combined outstanding summary">
        <div><span>Court still owed</span><strong>{formatPaise(courtOutstanding)}</strong></div>
        <div><span>Match bets owed</span><strong>{formatPaise(bettingOutstanding)}</strong></div>
        <div className="settlement-combined"><span>Combined outstanding</span><strong>{formatPaise(courtOutstanding + bettingOutstanding)}</strong></div>
      </section>

      <section className="settlement-section">
        <div className="settlement-section-heading">
          <div><p className="eyebrow">LEDGER A</p><h2>COURT EXPENSES</h2><p>Equal shares per session. The court booker’s own share is included.</p></div>
          <div className="ledger-total"><span>Total booked</span><strong>{formatPaise(courtTotal)}</strong></div>
        </div>
        {activeSessions.length === 0 ? (
          <div className="empty-state">
            <BadgeIndianRupee size={20} />
            <strong>No court expenses yet</strong>
            <p>Create a session to record the booking and attendee shares.</p>
            <button className="button button-secondary" onClick={onGoToSessions} type="button">Open sessions</button>
          </div>
        ) : (
          <div className="settlement-session-list">
            {activeSessions.map((session) => {
              const booker = playerName(session.bookedByPlayerId);
              const shares = splitCourtCost(session.courtCostPaise, session.playerIds);
              const received = session.courtPayments.reduce((sum, payment) => sum + payment.amountPaise, 0);
              const expected = session.playerIds.filter((id) => id !== session.bookedByPlayerId).reduce((sum, id) => sum + (shares[id] ?? 0), 0);
              const suggestions = getCourtSuggestions([session]);
              return (
                <article className="settlement-session" key={session.id}>
                  <div className="settlement-session-heading"><div><h3>{session.name}</h3><span>{session.sessionDate} · Paid upfront by {booker}</span></div><strong>{formatPaise(session.courtCostPaise)}</strong></div>
                  <div className="court-reimbursement-summary"><span>{formatPaise(received)} of {formatPaise(expected)} received</span><span>{session.playerIds.length} shares · {formatPaise(session.courtCostPaise)} total</span></div>
                  {suggestions.length > 0 ? (
                    <div className="suggested-payment-list">
                      {suggestions.map((payment, index) => (
                        <div className="suggested-payment" key={`${payment.fromPlayerId}-${payment.toPlayerId}-${index}`}>
                          <span className="suggested-direction"><strong>{playerName(payment.fromPlayerId)}</strong><span>pays</span><strong>{playerName(payment.toPlayerId)}</strong></span>
                          <strong className="suggested-amount">{formatPaise(payment.amountPaise)}</strong>
                          {canManage && <button className="button button-secondary" onClick={() => openPayment("court", payment, session.id)} type="button">Record payment</button>}
                        </div>
                      ))}
                    </div>
                  ) : <div className="settled-note"><Check size={14} />Court reimbursements are settled.</div>}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="settlement-section betting-settlement-section">
        <div className="settlement-section-heading">
          <div><p className="eyebrow">LEDGER B</p><h2>MATCH PAYMENTS</h2><p>Individual betting payouts from completed matches.</p></div>
          <div className="ledger-total"><span>Outstanding</span><strong>{formatPaise(bettingOutstanding)}</strong></div>
        </div>
        {matches.length === 0 ? (
          <div className="empty-state"><BadgeIndianRupee size={20} /><strong>No match payments yet</strong><p>Payments appear here after you record a match result.</p></div>
        ) : (
          <>
            <div className="betting-summary-line"><span>{bettingTransactionsCount} match payouts</span><span>{bettingPayments.length} confirmed</span></div>
            <div className="player-balance-list">
              {playerBalances.length === 0 ? (
                <div className="settled-note"><Check size={14} />All match payments are settled.</div>
              ) : playerBalances.map(({ playerId, balance }) => (
                <div className="player-balance-row" key={playerId}>
                  <span className={`player-balance-icon ${balance > 0 ? "receivable" : "payable"}`} aria-label={balance > 0 ? "To receive" : "To pay"}>{balance > 0 ? <ArrowDownRight size={15} /> : <ArrowUpRight size={15} />}</span>
                  <strong>{playerName(playerId)}</strong>
                  <span>{balance > 0 ? "To receive" : "To pay"}</span>
                  <b className={balance > 0 ? "receivable" : "payable"}>{formatPaise(Math.abs(balance))}</b>
                </div>
              ))}
            </div>
            {bettingSuggestions.length > 0 && (
              <div className="betting-suggestions">
                <div className="suggestion-heading">
                  <div><h3>Suggested settlements</h3><p>Minimum transfers to clear balances. Never marked paid automatically.</p></div>
                  <CircleHelp size={16} />
                </div>
                {bettingSuggestions.map((payment, index) => (
                  <div className="suggested-payment" key={`${payment.fromPlayerId}-${payment.toPlayerId}-${index}`}>
                    <span aria-label={`${playerName(payment.fromPlayerId)} pays ${playerName(payment.toPlayerId)}`} className="suggested-direction" role="img">
                      <strong>{playerName(payment.fromPlayerId)}</strong>
                      <ArrowRight aria-hidden="true" className="transfer-arrow" size={14} />
                      <strong>{playerName(payment.toPlayerId)}</strong>
                    </span>
                    <strong className="suggested-amount">{formatPaise(payment.amountPaise)}</strong>
                    {canManage && <button className="button button-secondary" onClick={() => openPayment("betting", payment)} type="button">Record payment</button>}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {paymentTarget && (
        <div className="modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) setPaymentTarget(null); }}>
          <section aria-labelledby="settlement-payment-title" aria-modal="true" className="modal" role="dialog">
            <div className="modal-heading">
              <div><h2 id="settlement-payment-title">Confirm payment</h2><p>{playerName(paymentTarget.from)} pays {playerName(paymentTarget.to)}. Partial payments are supported.</p></div>
              <button aria-label="Close dialog" className="icon-button" onClick={() => setPaymentTarget(null)} type="button"><X size={17} /></button>
            </div>
            <form onSubmit={savePayment}>
              <div className="field">
                <label htmlFor="settlement-payment-amount">Amount paid (₹)</label>
                <input autoFocus id="settlement-payment-amount" inputMode="decimal" onChange={(event) => setAmount(event.target.value)} value={amount} />
                <span className="field-hint">Suggested payment: {formatPaise(paymentTarget.amount)}</span>
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
              <div className="modal-actions">
                <button className="button button-secondary" onClick={() => setPaymentTarget(null)} type="button">Cancel</button>
                <button className="button button-primary" type="submit"><Check size={15} />Confirm payment</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
