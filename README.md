# Unreachable Facts — replay harness and aggregate numbers

Code and aggregate results for the paper *Unreachable Facts: Presence Gating and Budget Loss in a
Deployed Companion-Agent Memory*.

## What is here

```
code/    replay harness (run_e1.mjs, with conditions A–E and --k), the two LLM judges,
         and audit_selection.mjs, which decides whether a probe's fact really entered the prompt
schema/  probe manifests: probes_v2.json (99 probes: 69 positives, one per stored fact, plus 30
         negatives; IDs, strata and English paraphrases) and probes.json (the earlier 40-probe version)
numbers/ aggregate statistics quoted in the paper (numbers_v2.json is the 69-probe experiment;
         numbers.json, numbers_r2.json, numbers_r3.json are the earlier 40-probe version;
         numbers_annot.json holds the human-agreement statistics of §9)
```

## What is *not* here

- Raw conversations, memory stores, injection ledgers and diaries. They are private and are not released.
- The Chinese wording of the probes and the scoring keywords, and the personas that were used.
  Those strings quote third-party details, so `probes_v2.json` carries the IDs, strata, fact indices
  and English paraphrases only, plus the expected answer for the negative probes. `probes.json` is the
  earlier 40-probe version and still keeps its keyword rubric in the original language (single words
  and short phrases, not sentences).
- Model credentials: the harness reads an API key from `/root/.dsh/.credentials.yaml` by design;
  substitute your own.

## What these files are for

They are an audit aid, not a one-click reproduction. The replay harness expects a directory with
`probes.json`, `facts_raw.json`, `windows.json`, `summaries.json`, `card.md` and a `persons_prod.json`
snapshot; those are derived from the private deployment and are withheld. With your own deployment of
the same shape (`run_e1.mjs --dir <dir> --conditions A,B,C,D --present force`) the protocol can be
repeated, which is the point of releasing it.

## De-identification

The code is released as a snapshot of the deployed selector, with the messaging service it
ran on left unnamed: the service's per-person label in the rendered block is `ID` instead of
the service's own label (same width, so prompt budgets are unaffected), function and field
names that carried the service's name were renamed (`ownerId`, `pid`, `validId`), and the
owner account id in `run_e1.mjs` is a placeholder (`1234567890`) that has to be replaced with
your own. The selection, budget, and decay logic is unchanged. Source comments were removed before
release because several of them quoted deployment facts and group names; the code itself is unchanged.

## Numbers

`numbers/numbers.json` is produced by the table generator from the judged replay; `numbers_r2.json`
summarises the replication round and `numbers_r3.json` the third round together with the
budget-free (E) and oracle-k variants. Each entry names the quantity it covers.

`numbers/numbers_annot.json` holds the human-annotation statistics of §9: for each of the two
independent annotators, agreement and Cohen's κ against the three-judge majority (with a bootstrap
interval and the direction of the disagreements); the pairwise κ between them; the agreement of the
adjudicated labels with the judges; and Fleiss' κ with the author as a third rater. It is produced by
`paper/scripts/annot_kappa.py A.xlsx B.xlsx --adj=<author>.xlsx`, which needs the three filled sheets;
the sheets themselves stay private, so this file is the released summary rather than the raw labels.

## How selection is measured

Whether a probe's fact was *selected* is read off the rendered memory block, not off the per-fact
`usedCount` counter. The counter is also written by consolidation passes, so `usedCount > 0` means
"this fact has been injected at some point", and using it as a per-turn selection flag credits facts
that were used weeks earlier. The harness now records the block itself (`memText`), and
`code/audit_selection.mjs` matches the fact string against it, normalising the renderer's rewrites
(trailing punctuation, the third-person pronoun replaced by the first person in the owner's private chat) and any later correction of the fact.
For the runs published here the block was not recorded, so it was re-rendered from the same store
snapshot and the same presence set; the re-rendered block's character count matched the recorded
`memChars` for all 40 probes and all three presence settings.

## License

MIT (see LICENSE). The probe manifest and aggregate numbers are released under CC BY 4.0.
