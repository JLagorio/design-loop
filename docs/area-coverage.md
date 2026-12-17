# How init covers an application

Start at the approved root that contains the application and its shared packages. Open `.design-loop/reports/baseline.html` and compare **Application areas** with the screens and packages you expect to see. A baseline can only describe files that reached the analyzers.

## Find a missing screen

1. Search `.design-loop/audits/coverage.json` for its path. The `included` list records each scanned file, its batch and parser status. The `omitted` list gives a reason for each skipped candidate. When a path appears in neither list, check the selected root, exclusions, supported extensions and `enumerationComplete`.
2. Check the `productionAreas` list for the page path and review sample. Each production area has a generated `areas/*.md` page, including areas with zero findings or no assigned reviewer. Start at `reports/current/PRODUCT.md` for the linked index.
3. Follow the area's [workflow traces](workflow-traces.md) to inspect routes, components, event bindings and linked tests. A screen can be indexed even when its runtime route or handler is unresolved.

The [scanner](../packages/discovery/README.md) defaults to 256 files or 8 MiB per batch and continues through every eligible candidate. A file larger than the byte target runs by itself. The combined graph spans batches. Check parser warnings and coverage before interpreting a low finding count.

## How the planner groups files

The [planner](../packages/init/breadth.ts) uses project-relative paths to find likely boundaries. It keeps workspace prefixes, feature folders and route groups. It separates flat screens such as `src/Inbox.tsx` and `src/Preferences.tsx` and pairs a matching CSS module with its screen. The scanner may count both under `src` in its input totals.

Each area lists its file count, candidate UI file count, observed components and routes, retained findings, up to three representative paths, up to three leading rules and the exact files selected for review. The UI count includes renderable file extensions, stylesheets and files with observed component or route declarations. Those signals help select files for inspection. They cannot establish product intent, actual navigation or runtime behavior. Utility modules can form an area with zero UI files.

Empty files, recognized tests, fixtures, stories, examples and HTML mount shells stay out of production-area counts and independent review assignments. Any findings on those files remain in the full report after the production rows. Storybook inventory keeps its own source and build counts.

## Reading the priorities

The summary contains up to six findings. Each affected area gets a turn before any area receives another. Within a round the planner prioritizes errors, then categories the summary has not covered, warning severity, new rules and less represented workspaces. Original scan priority breaks ties. A rule can appear in multiple areas, but the summary includes it only once per area.

The report begins with these leads. All remaining production findings follow by severity, rotating areas within the severity band. `backlog/findings.json` includes every finding emitted by the analyzers, including repeated occurrences and errors. For instance, if one screen produces 300 control warnings and five later areas produce one each, all 305 are available for inspection. The dashboard paginates the list. [Finding history](recurrence.md) tracks repeated, absent and reappearing observations across comparable runs.

## What independent reviewers receive

The planner selects up to 32 nonempty files. It includes locations for the leads, related implementations and representative files across areas, including areas where the scanner found no issue. It alternates workspace roots and favors shared UI and entry points. If entire areas fall outside the sample, the coverage inventory identifies the omissions. An area with one selected file may still have other unreviewed files.

A reviewer receives files and cases. The report and proposed fixes stay separate. The sample affects only the independent assignment. A completed assignment establishes only what was exercised within its scope. Check `reviewSample.limits` for omitted areas and cover remaining gaps through a [separate review](reviews.md).
