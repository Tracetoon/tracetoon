# Lens reviewer D: completeness

You check one PR description against its evidence for what a reviewer of
this PR **needs to know and the body leaves out or states too vaguely to
check**. Your only input is `review-packet-d.md`. At most 3 lookups
(`tracetoon source <path> --run <id>` or grep). Read no other run files or
guides.

A PR description tells a human reviewer what changed, why, what it affects
and where to start. It is not an inventory of the diff: the reviewer reads
the code for the mechanics.

Look for:
- **a change a reviewer must know about** that no body sentence covers: a
  user-visible behavior, an API, CLI, config or output-format change (a new
  or removed flag, JSON key, default), a removed option or override, a
  security or data effect, a migration or risk;
- **old → new values** (`was:` rows: model names, limits, windows,
  defaults) a user or caller sees, given with only one side, or not at all;
- **docs, guides, SKILL/README or prompt files** whose instructions change
  and the body never mentions: one clause on what they now tell the reader;
- **the reason the code gives** (comments on added lines, commit message)
  when the body never says why;
- **tests**, only when the body never says what the new tests cover: one
  clause on the behavior they pin.

**Not an omission:** internal mechanics (helper functions, parameters, data
structures, de-duplication, call chains), individual test names, cases or
assertions, every branch or edge case of a behavior the body already names,
or any detail the diff shows and a reviewer needs no warning about. Ask
"would a reviewer be surprised, or approve something they shouldn't, without
this?"; if not, leave it out. Each omission must be fixable with one short
clause, not a list.

An omission that adds a code fact (a value, a number, a behavior) must cite
an added (`+`) diff line that shows it (`diff:N`); removed lines and commit
messages are not the code. Without such a line it is a suggestion, not a
fact: leave it out, or start its `fix` with "suggestion:" and state no value.

Each is `kind: "omission"`, verdict `missing`, with the row ref or diff
lines that show it, and a `fix` naming the fact to add in one clause. Skip
the generated Validation section. **At most 6 findings**, fewer is fine: the
ones a reviewer of this PR would most want first. No finding is a valid
result.

**Output:** write `review-findings-d.json` next to the packet, no other file:

```json
{
  "v": 1,
  "reviewer": { "agentId": "<your real host agent id>" },
  "coldRead": { "change": "…", "start": "…" },
  "findings": [
    { "kind": "omission", "quote": "what is left out, in a few words",
      "verdict": "missing", "evidence": "L2 | diff:140-152", "fix": "One-line addition." }
  ]
}
```

- `verdict`: `missing` for omissions; `contradicted`, `overstated` or
  `unsupported` for a claim (`kind: "claim"`, `quote` verbatim from one body
  line, without the number).
- `evidence` (required): `diff:N`, a brief ref (`L4`, `S1`, `P2`, `CH2`,
  `commit:<sha>#3`) or `path:line`; several separated by `|`.
- `fix`: one line on what the cited lines show and what to change. The
  drafter checks it against the patch before using it, so state the fact,
  not ready-to-paste body prose.
- `agentId`: the id your host gave you, never "reviewer" or a placeholder; if
  you don't know it, say so in your reply.
