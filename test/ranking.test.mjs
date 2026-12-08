import assert from "node:assert/strict";
import test from "node:test";
import { compare, checkDrops } from "../dist/evaluate.js";
import { parseJudgments, parseRun } from "../dist/inputs.js";

const row = { id: "q1", text: "Reset a door code", slice: "en", grades: { reset: 3, desk: 1, wifi: 0 } };
const queries = parseJudgments([row]);

function evaluate(first, second, k = 3, dataset = queries) {
  return compare(dataset, parseRun(first, dataset, "baseline"), parseRun(second, dataset, "candidate"), k);
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-12, actual + " differs from " + expected);
}

test("graded nDCG discounts later ranks, while reciprocal rank uses the first positive", () => {
  const { overall: { baseline, candidate } } = evaluate({ q1: ["unknown", "desk", "reset"] }, { q1: ["reset", "desk"] });
  near(baseline.ndcg, (1 / Math.log2(3) + 7 / 2) / (7 + 1 / Math.log2(3)));
  assert.equal(baseline.recall, 1);
  assert.equal(baseline.mrr, 0.5);
  assert.deepEqual(candidate, { recall: 1, mrr: 1, ndcg: 1 });
});

test("a short ranking keeps the full ideal denominator at k", () => {
  const { candidate } = evaluate({}, { q1: ["reset"] }).overall;
  near(candidate.ndcg, 7 / (7 + 1 / Math.log2(3)));
  assert.equal(candidate.recall, 0.5);
});

test("k truncates results and ideal gain, but recall still counts all relevant passages", () => {
  const { baseline, candidate } = evaluate({ q1: ["wifi", "reset"] }, { q1: ["reset", "desk"] }, 1).overall;
  assert.deepEqual(baseline, { recall: 0, mrr: 0, ndcg: 0 });
  assert.deepEqual(candidate, { recall: 0.5, mrr: 1, ndcg: 1 });
});

test("a missing query stays in the denominator, weighted per query across uneven slices", () => {
  const dataset = parseJudgments([row, { ...row, id: "q2" }, { ...row, id: "q3", slice: "ru" }]);
  const report = evaluate({}, { q1: ["reset", "desk"], q2: ["reset", "desk"] }, 2, dataset);
  near(report.overall.candidate.ndcg, 2 / 3);
  assert.deepEqual(report.queries[2].candidateTop, []);
  assert.equal(report.slices[1].candidate.ndcg, 0);
});

test("the guardrail includes each slice and allows a drop equal to its limit", () => {
  const dataset = parseJudgments([row, { ...row, id: "q2", slice: "ru" }]);
  const report = evaluate({ q2: ["reset", "desk"] }, { q1: ["reset", "desk"] }, 2, dataset);
  assert.deepEqual(checkDrops(report, 0), [{ group: "slice/ru", drop: 1 }]);
  assert.deepEqual(checkDrops(report, 1), []);
  assert.throws(() => checkDrops(report, NaN), /between 0 and 1/);
});

test("invalid grades, empty judgments and duplicate query IDs report an input error", () => {
  assert.throws(() => parseJudgments([]), /nonempty/);
  assert.throws(() => parseJudgments([row, row]), /duplicate query/);
  for (const grade of [-1, 0.5, 4, "3"]) {
    assert.throws(() => parseJudgments([{ ...row, grades: { a: grade } }]), /relevance grade/);
  }
  assert.throws(() => parseJudgments([{ ...row, grades: { a: 0 } }]), /positive relevance/);
});

test("unknown queries, repeated documents and malformed rankings cannot inflate a score", () => {
  assert.throws(() => parseRun({ orphan: [] }, queries, "candidate"), /unknown query/);
  assert.throws(() => parseRun({ q1: ["reset", "reset"] }, queries, "candidate"), /duplicate document/);
  assert.throws(() => parseRun({ q1: "reset" }, queries, "candidate"), /must be an array/);
  assert.throws(() => parseRun({ q1: [" "] }, queries, "candidate"), /nonempty string/);
  assert.throws(() => evaluate({}, {}, 0), /positive integer/);
});

test("a legal document ID that also names an object property is evaluated normally", () => {
  const dataset = parseJudgments([{ ...row, grades: { constructor: 3 } }]);
  assert.equal(evaluate({}, { q1: ["toString", "constructor"] }, 2, dataset).overall.candidate.mrr, 0.5);
});
