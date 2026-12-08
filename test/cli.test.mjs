import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

const files = ["examples/judgments.json", "examples/baseline.json", "examples/candidate.json"];
function cli(...args) {
  return spawnSync(process.execPath, ["dist/cli.js", ...args], { cwd: new URL("../", import.meta.url), encoding: "utf8" });
}

test("the demo gains overall but loses the Russian slice at the 0.05 guardrail", () => {
  const result = cli(...files, "--k", "3", "--format", "json", "--max-drop", "0.05");
  assert.equal(result.status, 1);
  const { overall, queries, guardrail } = JSON.parse(result.stdout);
  assert.equal(queries.length, 8);
  assert.ok(overall.candidate.ndcg > overall.baseline.ndcg);
  assert.deepEqual(guardrail.breaches.map(b => b.group), ["slice/ru"]);
  assert.equal(result.stderr, "");
});

test("text output can be read without enabling a gate", () => {
  const result = cli(...files, "--k", "3");
  assert.equal(result.status, 0);
  assert.match(result.stdout, /ru-01/);
  assert.match(result.stdout, /door-pin/);
});

test("invalid options and unreadable input use exit 2 and keep stdout empty", () => {
  for (const args of [[...files, "--k", "0"], [...files, "--max-drop", "oops"], [...files, "--format", "xml"], ["missing.json", ...files.slice(1)]]) {
    const result = cli(...args);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.ok(result.stderr.trim());
  }
});
