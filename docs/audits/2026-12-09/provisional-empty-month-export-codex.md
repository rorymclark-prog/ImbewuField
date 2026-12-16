# Provisional crop exports with no allowed months

- Date: 9 December 2026
- Reviewer: Codex. Google Antigravity's earlier read-only review identified the issue.
- Starting revision: public main `487667ed770d366f7581988171b6facc2914a279`, tree `abb8460efd6e2ce8e87e4a2f54e192ce6d699894`.
- Branch: `codex/global-planner-empty-month-export-20261209`.
- Previous audit: [Provisional report evidence pagination](../2026-11-14/provisional-print-pagination-codex.md).
- Evidence: synthetic fixture, real HTML exporter, WeasyPrint A4 and Poppler page inspection.

| Finding | Disposition | Evidence |
| --- | --- | --- |
| PROVISIONAL-PRINT-05 | Verified on branch | An explicit empty field-entry override printed only "(UTC months)". The shared formatter now displays "No months allowed". The evidence default still lists the source's months. |
| PROVISIONAL-PRINT-04 | Open | The earlier pagination milestone's successor review and hosted checks are outside this verification. |

## Verification

- Node 24 typecheck and all 397 affected checks passed, including live preview-component, print export, planning, adoption and calendar contracts.
- The regression assertion failed against the original formatter and passed with the correction. The printed evidence keeps the override and the source default distinct.
- The [output comparison](provisional-empty-month-export-output.json) records the generated HTML hashes. The selected and unknown exports are byte-identical across the change. All three fixtures retain the same resolver snapshots, including the entry-window state and fingerprint.
- The excluded fixture printed to seven A4 pages in both renders. Page 6 shows the revised phrase and the same underlying source months. The rest of the extracted PDF text matches. Both original page renders were visually inspected.
- This is a presentation correction. It supplies no farming values or local agronomic validation. Hosted browser, device and production checks are separate.

## Continuation

Use branch-head CI and preview results for any integration decision. Verify the other findings from the 9 December Antigravity review individually before taking implementation work from that review.
