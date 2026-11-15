# Supplied legal forms

The configured Gemini 3.6 Flash text prices are a dated estimate: $0.75 input / $3.75 output per million tokens through 2026-12-31, per Google's pricing page checked 2026-11-15. Update `config/pipeline.json` if rates or billing mode change; API tier is independent of a Gemini app subscription.

Successful PDF creation ends the drafting request with a deterministic download notice and one missing-information checklist, avoiding another model call. Other explicitly requested research must precede the draft tool. `node --env-file-if-exists=.env.local scripts/check-template-agent.mts` exercises the real configured provider against an in-memory FAKE case with no database writes.

Barry can fill the six original PDFs in `app/Lebanese_Legal_PDF_Templates` using the measured layouts in `config/document-templates.json`. The originals are preserved. `draft_paper` accepts either its existing `{}` office-paper request or `{template_id, scope_confirmed:true, fields:[{field,value,source,quote,document_id?}]}` for a supplied PDF.

The agent receives each template's purpose, exclusions and field names during drafting. It must check scope before selecting: the Swedish embassy POA application is not a POA; the Zahle form is municipality-specific; the residential lease has fixed printed terms (including three years and LBP). Printed text is not promoted to reviewed law. These are draft selection instructions, not a legal applicability determination.

Values must match an exact quote from the current user message, earlier user messages/grounded conversation state, or a read document. Missing/unmatched values stay blank. User assertions remain unverified. Model-assigned field meanings and printed clauses still require human review. Oversized or unsupported values stay blank with a reason; this version fills single-line text fields. It leaves signatures, stamps, selection boxes, and official-use sections for humans.

The artifact's versioned JSON contains the case/run IDs, template SHA-256, scope, per-field value/source/quote, missing-field reasons, and draft-only status. It is saved with the existing conversation message, with no new database schema. The Drafts panel displays fields and provenance, plus PDF and JSON downloads. The POST download endpoint authenticates a paralegal, reads the saved artifact using their RLS session, and regenerates the PDF from that saved contract. It never accepts client-provided field values or filesystem paths. A changed source hash requires a new draft.

The PDFs are interactive AcroForms with canonical values, widget appearances, an embedded OFL Arabic font and a FAKE draft notice. Rendering accounts for shaped glyph offsets and descenders. Editing a downloaded PDF does not update the saved JSON; ask Barry for a new draft to keep both synchronized.

Run `node scripts/check-template-pdfs.mjs` to generate FAKE PDF/JSON samples and rendered PNGs under `output/pdf/template-qa`. Unit tests reopen all six forms and check values, duplicate widgets, appearances, grounding, overflow, source preservation and hash mismatch rejection. No sending, payment recording, verification, completion or archiving occurs.
