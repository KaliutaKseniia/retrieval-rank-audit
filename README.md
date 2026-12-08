# Retrieval Rank Audit

Compare two versions of a search system against the same relevance judgments. This TypeScript CLI reports which questions improved, which lost relevant passages and whether a language or topic slice fell below a release threshold.

## Try the bilingual help-center example

Use Node.js 22 or later. The example runs offline after installation.

```sh
npm ci
npm run demo
```

The fixture contains four coworking questions in English and their Russian counterparts. Both versions search the same eight [help-center passages](examples/passages.md). The rankings and judgments are synthetic.

| Slice | Questions | Baseline nDCG@3 | Candidate nDCG@3 |
| --- | ---: | ---: | ---: |
| All questions | 8 | 0.711 | 0.881 |
| English | 4 | 0.422 | 1.000 |
| Russian | 4 | 1.000 | 0.762 |

The Russian door-code query explains most of the loss. The candidate drops the PIN reset guide from the top three and puts the front-desk fallback third. The text report prints both ranked lists so a reviewer can trace the change.

## Use your own runs

Supply a [judgment array](examples/judgments.json) with one unique query ID, question, slice and map of document grades per row. Supply each [run](examples/candidate.json) as an object mapping query IDs to ordered arrays of unique document IDs. The first document has rank 1.

```sh
npm run build
node dist/cli.js examples/judgments.json examples/baseline.json examples/candidate.json --k 3 --format json
node dist/cli.js examples/judgments.json examples/baseline.json examples/candidate.json --k 3 --max-drop 0.05
```

The last command exits with **1** on the sample because the Russian slice drops by 0.238. The guardrail compares unrounded nDCG for the full set and each slice. Exit **0** means the report completed and any configured guardrail passed. Exit **2** indicates invalid arguments or input.

## How scoring works

| Metric | Per-query calculation at cutoff k |
| --- | --- |
| Recall | Count of retrieved positive judgments divided by all known positives for the query. |
| MRR | Reciprocal of the first positive rank, or zero if no positive appears. The report averages these reciprocal ranks. |
| nDCG | Sum of discounted gains divided by the best possible discounted gain at k. A grade of g contributes (2ᵍ − 1) / log₂(rank + 1). |

Grades run from 0 to 3. Unjudged documents score zero. Each query needs at least one positive judgment. A missing query in a run scores zero for that run and stays in the averages. Each query has equal weight. Short result lists still use the ideal ranking at the requested cutoff. Duplicated document IDs and unknown query IDs produce input errors.

```sh
npm test
```

The suite covers hand-calculated scores, missing results, short rankings, uneven slices, cutoff boundaries and CLI exit codes. Independent portfolio project built with AI assistance.
