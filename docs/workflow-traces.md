# Following a workflow in source

Open `.design-loop/intelligence/workflow-traces.json` after init. Start with the entry file or route you want to review. Check the source digest, limits and coverage in the application graph before relying on a count. The tracer uses the combined graph across all batches, including resolved workspace packages and configured aliases.

## Read a trace

A trace groups observations by production module. Entry candidates include route declarations, page and screen conventions, standalone components and modules with event handlers. A feature can have its own trace even when a parent page renders it. A router with multiple paths gets one trace with a gap to check the targets. The engine does not infer a user goal or assign every interaction to every path.

For a synthetic calendar page, follow these links.

1. Find `/calendar` in `routes`. Inspect the entry file at the cited line.
2. Follow `components` from the page to `ScheduleForm` and then to `Button`. The form is a direct render and the button is transitive. A `shared` flag means multiple production files render that component or it lives in a conventional UI or shared directory. Check the public API and design guidance before reusing it.
3. Compare `events` with `writes[].event`. The form may bind `onSubmit` to `checkInput` and `action` to `book`. If only `book` calls an HTTP POST helper, only the second binding gets that write. Each write includes a file, line and module path. Inspect `state` separately for state declarations in the rendered modules.
4. Check `tests[].match`. A screen import, write-module import or unique literal browser route visit gives you a place to inspect assertions. A test of the write helper alone leaves the screen test gap open. Matching filenames and story examples do not qualify.
5. Review `gaps` and run the relevant tests and browser checks in a trusted environment. Confirm the actual interaction, visible result, persistence and failure recovery independently. The trace stays at `verification: "not-run"` even when every link is present.

## What a link means

Paths are project-relative and line numbers start at one. Component paths follow observed JSX renders. Write paths continue from the binding through supported function calls and re-exports. A local operation stays in one file, a direct link reaches another file in one step and a transitive link crosses an intermediate module. Test paths start at the test file. The tracer follows resolved values and skips type-only imports. Test counts include any linked test module. Neither an import nor a route visit proves that the test exercises the behavior or passes.

The tracer recognizes JSX event bindings and native form actions. Supported write signals include explicit write verbs in literal fetch options and default Axios calls, plus browser storage changes. The report excludes request bodies, endpoint arguments, storage keys, UI copy and test descriptions. Treat file paths, route declarations and symbol names as project information.

For a binding such as `onChange={bindCell(key)}`, the tracer follows a local factory that directly returns a function and marks the event with `factory: true`. The traced event starts inside the returned function. Arguments evaluated during rendering stay outside that path. The tracer follows immediately invoked closures, including async ones, and leaves deferred callbacks unresolved.

Analysis is static and grouped by file. Branches, callbacks passed through props, dynamic dispatch, custom clients, ambiguous names and unsupported templates can leave links unresolved. A route convention alone can still produce a trace with gaps. A missing link is a review question. A read-only screen may require no write at all.

## Desktop commands

For Tauri applications, the top-level `nativeCalls` inventory records literal command identifiers and their source locations across production scripts. It includes commands without a known UI entry point. The `nativeCalls` on each trace show which sites have a static path from an event binding. An event can name a bound `handler` or identify a direct call in an inline callback via `inlineCall`. A site can appear in several traces or in multiple handlers on the same screen. Count sites using the top-level inventory.

Discovery recognizes named and namespace imports from Tauri's core and legacy API modules, awaited dynamic imports and simple local functions forwarding a command parameter to `invoke`. The reported line points to the call providing the literal command. Computed commands, plugin command paths and identifiers outside the supported character set are omitted. Command payloads are never recorded. Where available, `targets` lists candidate native implementation locations.

An invocation could read data, change it or trigger a dialog. It contributes nothing to the write count. Inspect the native implementation, confirm registration and verify the effect in an approved desktop run. Browser previews can take a different branch.

## Desktop boundaries

For a literal Tauri command the engine checks eligible Rust source for an annotated function with the same name. Each call retains zero, one or multiple candidate declarations. Check registration, the active branch, application state and actual persistence separately. Comments, string examples, test directories and explicit command renames are excluded. Macros, generated bindings and dynamic command names require a manual check.
