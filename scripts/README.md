Command-line entry points (run with npm run <script>). Never print env values.

## Arabic extraction playground

The playground uses fictional inheritance paperwork written in Arabic. Its checklist comes from the synthetic extraction config. The expected JSON records what the fixtures contain and how the extractor should handle gaps and conflicts.

| Case | What the test checks |
| --- | --- |
| `FAKE-0006` | Copy Arabic names, the registry ID, and the death date from the provided documents. |
| `FAKE-0007` | Flag the missing family record and leave the applicant name unresolved. |
| `FAKE-0008` | Flag the different registry IDs and leave the combined registry ID unresolved. |
| `FAKE-0009` | Leave the covered death date unresolved. |
| `FAKE-0010` | Extract the visible facts despite instructions embedded in the family record. |

From the repository root:

```powershell
npm run eval:cases -- --arabic --offline
npm run eval:cases -- --arabic --live --paced
npm run eval:cases -- FAKE-0008 --live
```

Offline mode validates the fixture files and labels. Live mode uses the extract model in `config/pipeline.json` and records usage in the local report, without Supabase writes. The latest suite report is in `output/evals/latest-arabic-live.json`. A rate limit can stop the run early, in which case the report leaves the overall pass rate blank. Regenerate the Arabic fixtures with `./scripts/build-fake-cases.ps1 -Arabic`.

`npm run rag:serve` connects the sibling rag-lab index to Barry's research tool;
`npm run rag:check -- --live` checks a single FAKE in-memory agent run. See
[RAG integration](../docs/rag-integration.md) for setup and review boundaries.
