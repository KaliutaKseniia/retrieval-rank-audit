export interface Query {
  id: string;
  text: string;
  slice: string;
  grades: Map<string, number>;
}

export type Run = Map<string, string[]>;

function record(value: unknown, label: string): Record<string, unknown> {
  if (value === null || Array.isArray(value) || typeof value !== "object") {
    throw new Error(label + " must be a JSON object");
  }
  return value as Record<string, unknown>;
}

function identifier(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim() || value.trim() !== value) {
    throw new Error(label + " must be a nonempty string without surrounding whitespace");
  }
  return value;
}

export function parseJudgments(raw: unknown): Query[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error("judgments must be a nonempty array");
  }
  const seen = new Set<string>();
  return raw.map((item, index) => {
    const row = record(item, "judgments[" + index + "]");
    const id = identifier(row.id, "query ID");
    if (seen.has(id)) throw new Error("duplicate query ID " + id);
    seen.add(id);
    const text = identifier(row.text, id + " text");
    const slice = identifier(row.slice, id + " slice");
    const grades = new Map<string, number>();
    for (const [document, grade] of Object.entries(record(row.grades, id + " grades"))) {
      identifier(document, id + " document ID");
      if (typeof grade !== "number" || !Number.isInteger(grade) || grade < 0 || grade > 3) {
        throw new Error(id + "/" + document + " needs an integer relevance grade from 0 to 3");
      }
      grades.set(document, grade);
    }
    if (![...grades.values()].some(grade => grade > 0)) {
      throw new Error(id + " needs at least one positive relevance judgment");
    }
    return { id, text, slice, grades };
  });
}

export function parseRun(raw: unknown, queries: Query[], label: string): Run {
  const known = new Set(queries.map(query => query.id));
  const run: Run = new Map();
  for (const [id, documents] of Object.entries(record(raw, label))) {
    if (!known.has(id)) throw new Error(label + " contains unknown query " + id);
    if (!Array.isArray(documents)) throw new Error(label + "/" + id + " must be an array");
    const ranking = documents.map(value => identifier(value, label + "/" + id + " document ID"));
    if (new Set(ranking).size !== ranking.length) {
      throw new Error(label + "/" + id + " contains duplicate document IDs");
    }
    run.set(id, ranking);
  }
  return run;
}
