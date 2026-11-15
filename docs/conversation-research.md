# Conversation context and research

The reported FAKE SARL dialogue exposed a routing and context problem, not evidence
that model weights needed training. A latest-message keyword check missed the original
request for legal steps, six-turn recall lost earlier details, and the system prompt
instructed one question at a time. Source metadata alone could not support a useful
research response.

Conversation planning now restores a compact `matterState` from saved Barry messages,
uses recent user statements to support additions/corrections, and preserves the requested
deliverable. New facts require an exact supporting user quote and value. They remain
user assertions, not verified evidence. Existing conversations can bootstrap from up
to forty stored turns. A user can answer the remaining client-information checklist
in one message; supplied facts are not requested again.

For a substantive conversation turn there is one bounded planning call and one answer
call. Plain greetings skip planning. The planner produces at most two self-contained
Arabic research queries, retaining the legal form and activity from the matter instead
of searching a vague latest reply such as “what documents?”. Search ownership stays
with Barry. Registration and regulated-activity permissions may require different
queries. No transaction name is branched on in engine code.

`config/research-sources.json` supplements local search with explicitly scoped official
procedure summaries and source aliases. These are not lawyer-reviewed law; no review
identity, legal verification, or approval is created by adding an entry. The initial
SARL guidance is from IDAL's official registration page, checked on 2026-11-15. Its
publication update date and applicability to the precise client scenario still need
practitioner review. It does not establish supplement-import permissions.

Research answers may select verbatim source excerpts for notes labelled pending lawyer
review. Code checks every selected source ID and quote against actual retrieval. A
fabricated quote fails the response rather than acquiring a citation badge. Questions,
source notes and known user facts remain distinct; verified-law citation and irreversible
action gates are unchanged.

Run `node --conditions=react-server --env-file-if-exists=.env.local scripts/check-conversation.mts`
for one live FAKE replay, with no database writes. It uses the real context planner,
retrieval bridge, source catalog and answer generation, and records results under ignored
`output/evals/conversation-replay.json`. Unit tests cover source aliases, context retention,
untrusted fact rejection, grouped questions, contextual searches and quote rejection.
This is orchestration/prompt tuning, not model-weight fine-tuning or a legal accuracy benchmark.
