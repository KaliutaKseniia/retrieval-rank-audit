import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { checkDrops, compare, type Report } from "./evaluate.js";
import { parseJudgments, parseRun } from "./inputs.js";

const usage = "Usage: node dist/cli.js JUDGMENTS BASELINE CANDIDATE [--k N] [--format text|json] [--max-drop D]";

async function jsonFile(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new Error(path + ": " + (error instanceof Error ? error.message : String(error)));
  }
}

function textReport(report: Report): string {
  const fmt = (value: number) => value.toFixed(3);
  const lines = ["Rank cutoff " + report.k + " | baseline -> candidate", ""];
  for (const row of [{ name: "overall", ...report.overall }, ...report.slices]) {
    const scores = (["ndcg", "recall", "mrr"] as const).map(metric =>
      metric + " " + fmt(row.baseline[metric]) + " -> " + fmt(row.candidate[metric]));
    lines.push(row.name + " (" + row.count + ")  " + scores.join(" | "));
  }
  lines.push("", "Changed queries by nDCG (largest losses first)");
  const changes = report.queries
    .map(row => ({ row, delta: row.candidate.ndcg - row.baseline.ndcg }))
    .filter(({ delta }) => Math.abs(delta) > 1e-12)
    .sort((a, b) => a.delta - b.delta);
  for (const { row, delta } of changes) {
    lines.push(row.id + "  " + (delta > 0 ? "+" : "") + fmt(delta) + "  " + row.text);
    lines.push("  [" + row.baselineTop.join(", ") + "] -> [" + row.candidateTop.join(", ") + "]");
  }
  if (!changes.length) lines.push("(none)");
  return lines.join("\n");
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      k: { type: "string", default: "5" }, format: { type: "string", default: "text" },
      "max-drop": { type: "string" }, help: { type: "boolean", short: "h" }
    }
  });
  if (values.help) { console.log(usage); return 0; }
  const [judgmentsPath, baselinePath, candidatePath] = positionals;
  if (positionals.length !== 3 || !judgmentsPath || !baselinePath || !candidatePath) throw new Error(usage);
  if (values.format !== "text" && values.format !== "json") throw new Error("format must be text or json");
  if (!/^[1-9]\d*$/.test(values.k!)) throw new Error("k must be a positive integer");
  const [judgments, first, second] = await Promise.all([judgmentsPath, baselinePath, candidatePath].map(jsonFile));
  const queries = parseJudgments(judgments);
  const report = compare(queries, parseRun(first, queries, "baseline"), parseRun(second, queries, "candidate"), Number(values.k));
  const threshold = values["max-drop"];
  if (threshold !== undefined && threshold.trim() === "") throw new Error("max-drop needs a number");
  const breaches = threshold === undefined ? [] : checkDrops(report, Number(threshold));
  if (values.format === "json") {
    console.log(JSON.stringify({ ...report, guardrail: threshold === undefined ? null : { maxDrop: Number(threshold), breaches } }, null, 2));
  } else {
    console.log(textReport(report));
    if (threshold !== undefined) {
      console.log("\nnDCG guardrail (maximum drop " + threshold + "): " + (breaches.length ? "FAIL" : "PASS"));
      for (const { group, drop } of breaches) console.log("  " + group + " dropped " + drop.toFixed(3));
    }
  }
  return breaches.length ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
}
