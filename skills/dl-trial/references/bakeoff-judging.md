# Bake-Off Generation & Blind Judging Protocol

When a consequential mechanism or multi-screen workflow stays genuinely disputed after `dl-explore`, develop competing candidates cleanly instead of arguing in chat, then judge them against locked criteria before synthesizing.

## 1. Guarded Activation (Do Not Waste Bake-Offs)

Use a formal bake-off only when two or more mechanisms have incompatible state models or Column/Row trade-offs that prose cannot resolve. Skip bake-offs for settled minor polish, obvious bug fixes, or choices an existing `.design-loop/decisions/*.md` entry already governs cleanly.

## 2. Unanchored Candidate Construction

1. Lock the **common brief** first: exact `totalCount`, messy `TrialItem[]`, interruption scenarios, Column vs. Row role priorities, and pre-registered evaluation questions. Never tune criteria after building to rescue a favorite.
2. When comparing bespoke prototypes or code sketches across subagents, give every candidate the identical messy dataset (`templates/trial-spec.template.json`) in isolated scratch workspaces.
3. Require concrete structural differentiation—candidate sketches must specify exact visible controls, keyboard flow, recovery states, and what becomes unreachable.

## 3. Independent Assessment & Coherent Synthesis

- Score nothing with invented weighted percentages (`4.2/5`). Instead evaluate directly against hard failure gates:
  1. Did any layout allow accidental approval on a missing artifact or lookalike filename?
  2. Did draft text or filter state vanish between layout swaps or interruptions?
  3. Can both Column and Row roles observe concurrent updates safely?
- Never staple incompatible parts from two avenues into a cluttered Frankenstein layout ("Hybrid"). A synthesis is valid only if the combined mechanism removes the conflict while honoring `dl-craft` visual hierarchy.
- Return incomplete/unresolved honestly if fewer than two viable options survived testing or only the human can settle a value priority between speed and safety.

## 4. Worked Assessment Output Format

When reporting a bake-off or multi-layout judgment, return concrete operational evidence rather than generic pros/cons:

```markdown
- Winner: List beside evidence (Split) + J/K/A/F/D keyboard shortcuts from Focus
- Why it won at #19/20: Keeps Q3-Payroll-Access-Export-v2.csv (#17) visible beside -v2-final.csv (#19) while preserving active filter across Escape/Close.
- Rejected runner-up: Focus alone hid peer lookalike files during keyboard triage; Grid cramped long draft notes on 375px viewports.
- Unresolved risk for build: Must verify 320px master list collapse retains filter chip cleanly on mobile.
```

## 5. Escalation Gate

Stop and return control cleanly to the user whenever two viable directions tie purely on human tolerance for speed vs. safety friction. Never invent user taste silently.

## 6. Anti-Patterns in Multi-Candidate Trials

- **Anchoring the judge**: Sending the coordinator's summary recommendation inside the judge brief. Keep judge briefs blind to candidate authors and prior team debate.
- **Cosmetic scoring rubrics**: Assigning fake points (`Ease: 8/10`, `Clarity: 9/10`) to declare a narrow win; report binary hard-gate passes and concrete failure cases instead.
- **Dropping rejected trade-offs**: Omitting *why* candidate C lost hides the exact scenario (`375px` mobile vs. 20th-review batch speed) that production engineers still need to guard against.
- **Testing clean data**: Judging candidates only on empty state or happy path hides lookalike filename ambiguity and interrupted draft recovery failures.
- Preserve every unanchored candidate directory or summary artifact long enough for the owner to inspect before pruning temporary folders.
- Record concrete follow-up edge cases cleanly even for the winning layout so `dl-plan` inherits every failure seam.
