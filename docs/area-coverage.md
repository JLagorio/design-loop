# How init covers an application

Start with the full application root. Open the baseline and compare the **Application areas** list with the screens and shared packages you expect to see. Check scan limits before interpreting a low count. A baseline can only describe files that reached the analyzers.

## How the planner groups files

The [planner](../packages/init/breadth.ts) uses project-relative paths to find likely boundaries. It keeps workspace prefixes, feature folders and route groups. It separates flat screens such as `src/Inbox.tsx` and `src/Preferences.tsx` and pairs a matching CSS module with its screen. The scanner may count both under `src` when recording its input budget.

Each area lists its file count, candidate UI file count, observed components and routes, retained findings, up to three representative paths, up to three leading rules and the exact files selected for review. The UI count includes renderable file extensions, stylesheets and files with observed component or route declarations. Those signals help select files for inspection. They cannot establish product intent, actual navigation or runtime behavior. Utility modules can form an area with zero UI files.

Empty files, recognized tests, fixtures, stories, examples and HTML mount shells stay out of production-area counts and independent review assignments. Any findings on those files remain in the full report after the production rows. Storybook inventory keeps its own source and build counts.

## Reading the priorities

The summary contains up to six findings. Each affected area gets a turn before any area receives another. Within a round the planner prioritizes errors, then categories the summary has not covered, warning severity, new rules and less represented workspaces. Original scan priority breaks ties. A rule can appear in multiple areas, but the summary includes it only once per area.

The report begins with these leads. All remaining production findings follow by severity, rotating areas within the severity band. The backlog retains repeated findings and all errors, subject to the analyzers' own budgets. A missing rule can mean a parsing limitation or an unsupported stack. A complete review requires reading beyond the summary.

## What independent reviewers receive

The planner selects up to 32 nonempty files. It includes locations for the leads, related implementations and representative files across areas, including areas where the scanner found no issue. It alternates workspace roots and favors shared UI and entry points. If entire areas fall outside the sample, the coverage inventory identifies the omissions. An area with one selected file may still have other unreviewed files.

A reviewer receives files and cases. The report and proposed fixes stay separate. A completed assignment establishes only what was exercised within its scope. Check gaps through another authorized review or targeted follow-up.

## What happens at a finding limit

The component analyzer retains up to 250 findings, architecture up to 500, and the design, styling and discovery analyzers each retain up to 1,000. A limit message indicates a sampled backlog. Counts can exceed the number of retained rows.

Under each limit the analyzer preserves its original ordering. On overflow, a bounded collector rotates areas, files and rules, giving production findings priority over examples and retaining errors first within those groups. For instance, if a screen contains 300 custom controls and five later areas each have one, the component sample can include all five later areas. Independent limits on source scanning, parsing, JSX elements, graph nodes and CSS declarations still apply. No sampling policy can recover a finding the analyzer did not reach.
