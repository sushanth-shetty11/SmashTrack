import assert from "node:assert/strict";
import test from "node:test";
import { getBalances, minimizeTransfers } from "./settlement";

test("combines the five sample match transactions into two transfers", () => {
  const balances = getBalances([
    { fromPlayerId: "Prajwal", toPlayerId: "Sushanth", amountPaise: 5_000 },
    { fromPlayerId: "Nithin", toPlayerId: "Kiran", amountPaise: 5_000 },
    { fromPlayerId: "Sushanth", toPlayerId: "Kiran", amountPaise: 5_000 },
    { fromPlayerId: "Abel", toPlayerId: "Prajwal", amountPaise: 5_000 },
  ]);
  const payments = minimizeTransfers(balances);

  assert.equal(payments.length, 2);
  assert.deepEqual(payments.reduce((sum, payment) => sum + payment.amountPaise, 0), 10_000);
  assert.deepEqual(new Map(getBalances(payments)), new Map([
    ["Nithin", -5_000],
    ["Kiran", 10_000],
    ["Abel", -5_000],
  ]));
});

test("minimizes transfers when several players owe the same receiver", () => {
  const payments = minimizeTransfers(new Map([
    ["a", -2_000],
    ["b", -3_000],
    ["c", -5_000],
    ["receiver", 10_000],
  ]));

  assert.equal(payments.length, 3);
  assert.ok(payments.every((payment) => payment.toPlayerId === "receiver"));
  assert.equal(payments.reduce((sum, payment) => sum + payment.amountPaise, 0), 10_000);
});

test("returns no transfers when every balance is settled", () => {
  assert.deepEqual(minimizeTransfers(new Map([["a", 0], ["b", 0]])), []);
});