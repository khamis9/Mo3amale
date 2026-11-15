# config/

Data that drives the pipeline. No category is ever named in code.

- `pipeline.json`: the list of category slugs, the classification confidence threshold,
  which provider and model each LLM task uses, and model pricing (USD per million tokens).
- `mo3amle.<slug>.json`: one file per category. A category config is our "playbook"
  (PLAN.md). `status: "stub"` means the details are not programmed yet.
- `mo3amle.example.json`: template only; never loaded.
- `templates/<id>.json`: client message templates (`kind`, `language`, `subject`, `body`). Placeholders:
  `{{client_name}}`, `{{reference}}`, `{{items}}` only. A playbook names its templates under `drafts`.
  TODO(_lawyer): confirm the wording and add the Arabic version (`client_request.ar`).
- A field's `variant_anchors` lets investigate accept two spellings of it as one person when those
  anchor fields are all found and agree. `inheritance_deed` anchors `deceased_name` on `registry_id` only.
  TODO(_lawyer): PLAN.md asks for register number, locality and mother's name; add those fields and anchors.

Add a category: add its slug to `pipeline.json` and create `mo3amle.<slug>.json`. No code change.

TODO(_lawyer): confirm each description and fill the documents with the practitioner.
`inheritance_deed` carries the four fields the Groq prototype was evaluated on, so extraction can run;
its document kinds and fields are FAKE test data, not confirmed legal requirements.
Never invent fees: `amount` stays `null` until sourced.
