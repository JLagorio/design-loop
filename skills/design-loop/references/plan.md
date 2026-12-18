# Make the next change executable

Honor existing decisions and distinguish assumptions from approved requirements. A discussion stays in chat. For an explicitly authorized implementation continue into the selected delivery procedures. When resuming, check the existing task before proposing a new plan.

1. Identify the smallest complete behavior, what must remain unchanged, and the current seam to reuse. Trace each change to a specific component, function or service, its state owner and the test that will observe it. Verify paths and available project commands. Name proposed new files as such.
2. Put the risky assumption first. Specify a failing regression or a baseline check, the minimal change to pass it and the checks before expanding. Order dependent changes. Isolate unresolved product choices so shared preparation can proceed.
3. For each critical case give a trigger, observable result, forbidden side effect and evidence source. Cover normal use, failure and recovery, and the nearest affected neighbor. Distinguish a mock from the real integration. Include a safe way to back out the change when relevant.
4. Keep a small fix to a few lines. For substantial work, show the sequence, dependencies and verification commands. State which checks have actually run. A proposed test is still pending.

Before presenting a substantial plan, have a fresh reviewer look for an omitted consumer, an intentional variation or a failing case the plan overlooks. Inspect the evidence yourself. Replace weak steps, add concrete regressions, and recheck the disputed case and any newly exposed dependency. Explain which evidence changed the plan. Respect the read-only boundary and disclose unavailable review.
