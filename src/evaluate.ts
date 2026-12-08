import type { Query, Run } from "./inputs.js";

export interface Metrics {
  recall: number;
  mrr: number;
  ndcg: number;
}

function discountedGain(grades: number[]): number {
  return grades.reduce((sum, grade, i) => sum + (2 ** grade - 1) / Math.log2(i + 2), 0);
}

function score(query: Query, top: string[], relevantCount: number, idealGain: number): Metrics {
  const grades = top.map(doc => query.grades.get(doc) ?? 0);
  const firstHit = grades.findIndex(grade => grade > 0);
  return {
    recall: grades.filter(grade => grade > 0).length / relevantCount,
    mrr: firstHit < 0 ? 0 : 1 / (firstHit + 1),
    ndcg: discountedGain(grades) / idealGain
  };
}

interface QueryResult {
  id: string;
  text: string;
  slice: string;
  baseline: Metrics;
  candidate: Metrics;
  baselineTop: string[];
  candidateTop: string[];
}

function mean(rows: QueryResult[], run: "baseline" | "candidate"): Metrics {
  const totals = { recall: 0, mrr: 0, ndcg: 0 };
  for (const row of rows) {
    totals.recall += row[run].recall;
    totals.mrr += row[run].mrr;
    totals.ndcg += row[run].ndcg;
  }
  return { recall: totals.recall / rows.length, mrr: totals.mrr / rows.length, ndcg: totals.ndcg / rows.length };
}

function summary(rows: QueryResult[]) {
  return { count: rows.length, baseline: mean(rows, "baseline"), candidate: mean(rows, "candidate") };
}

export function compare(queries: Query[], baseline: Run, candidate: Run, k: number) {
  if (!Number.isSafeInteger(k) || k < 1) throw new Error("k must be a positive integer");
  if (!queries.length) throw new Error("at least one judged query is required");
  const slices = new Map<string, QueryResult[]>();
  const results = queries.map(query => {
    const ideal = [...query.grades.values()].filter(grade => grade > 0).sort((a, b) => b - a);
    const idealGain = discountedGain(ideal.slice(0, k));
    const baselineTop = (baseline.get(query.id) ?? []).slice(0, k);
    const candidateTop = (candidate.get(query.id) ?? []).slice(0, k);
    const row: QueryResult = {
      id: query.id, text: query.text, slice: query.slice, baselineTop, candidateTop,
      baseline: score(query, baselineTop, ideal.length, idealGain),
      candidate: score(query, candidateTop, ideal.length, idealGain)
    };
    const group = slices.get(query.slice);
    if (group) group.push(row);
    else slices.set(query.slice, [row]);
    return row;
  });
  return {
    k, overall: summary(results),
    slices: [...slices].map(([name, rows]) => ({ name, ...summary(rows) })),
    queries: results
  };
}

export type Report = ReturnType<typeof compare>;

export function checkDrops(report: Report, maxDrop: number) {
  if (!Number.isFinite(maxDrop) || maxDrop < 0 || maxDrop > 1) {
    throw new Error("max-drop must be between 0 and 1");
  }
  const groups = [{ name: "overall", ...report.overall }, ...report.slices.map(s => ({ ...s, name: "slice/" + s.name }))];
  return groups
    .map(group => ({ group: group.name, drop: group.baseline.ndcg - group.candidate.ndcg }))
    .filter(result => result.drop > maxDrop + 1e-12);
}
