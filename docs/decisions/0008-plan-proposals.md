# 0008: Agent output is a `PlanProposal`; only `decidePlan` adds its tasks

- **Withdrawn 2026-12-30 (PAR-180), decided by Daniel:** the assistant that drafted plans was removed, so nothing creates a `PlanProposal`. Saved ones are kept in the database and the export, and are not shown. Kept as history.
- Status: Accepted (decision approved by Daniel on 2026-11-10; this wording still needs his read before merge)
- Date: 2026-11-10

## Context
Rule 4 says nothing changes the person's plan without approval, and names `decide(rec, 'approved')` as the only way tasks change. An agent that drafts a plan adds tasks, which rule 4 did not cover. `Recommendation` cannot carry a plan: the feed, review and next-actions code treat any unknown kind as a move (noted in PAR-130).

## Decision
1. A model's reply becomes a `PlanDraft` only after `validateDraft` accepts it. A valid draft is stored as a `PlanProposal`, a record of its own. A proposal changes nothing.
2. `decidePlan(proposal, 'approved', tasks, ctx)` is the only code that adds agent-proposed tasks. `'declined'` adds none. Approving twice adds nothing more. Undo restores the previous task list exactly.
3. The model never sets importance, urgency, a deadline or a time. Importance and the deadline come from the `Milestone` the person wrote. Time comes from the engine.
4. Approved tasks are added without `scheduledAt`. `planDays` places them like any other flexible task, against capacity, on the phone. No new scheduling code.
5. Every added task carries the draft's `reason` as `Task.contribution` (rule 5), and its `proposalId`.
6. `Milestone` is the domain name for a goal with a done-criterion and an optional deadline. `Task.milestoneId` already points at it. The UI says "Goal".

## Consequences
- AGENTS.md rule 4 gains one sentence naming `decidePlan`.
- `docs/architecture/data-model.md` gains `Milestone`, `PlanProposal` and `AgentEvent`, and three `Task` fields: `doneWhen`, `proposalId`, `verification`.
- Estimates from a model go in as `baseEstimateMin` and are corrected by the person's own per-kind bias, like any other task.
