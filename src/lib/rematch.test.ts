import assert from "node:assert/strict";
import test from "node:test";
import { buildRematchTeams, teamsAreFree } from "./rematch";

const doubles = { teamAPlayerIds: ["a1", "a2"], teamBPlayerIds: ["b1", "b2"] };

test("same keeps both teams and does not share arrays with the source", () => {
  const teams = buildRematchTeams(doubles, "same");
  assert.deepEqual(teams, { teamA: ["a1", "a2"], teamB: ["b1", "b2"] });
  teams!.teamA.push("x");
  assert.equal(doubles.teamAPlayerIds.length, 2);
});

test("swap trades partners across the net in doubles", () => {
  assert.deepEqual(buildRematchTeams(doubles, "swap"), { teamA: ["a1", "b1"], teamB: ["a2", "b2"] });
});

test("swap does not apply to singles", () => {
  assert.equal(buildRematchTeams({ teamAPlayerIds: ["a"], teamBPlayerIds: ["b"] }, "swap"), null);
});

test("teamsAreFree is false when anyone is already on court", () => {
  const teams = { teamA: ["a1", "a2"], teamB: ["b1", "b2"] };
  assert.equal(teamsAreFree(teams, new Set()), true);
  assert.equal(teamsAreFree(teams, new Set(["b2"])), false);
});
