# Optional local MCP server

The Design Loop skill works without a server. Enable MCP when another client needs to ask read-only questions about one product. Installing the plugin does not start this process.

## Connect one product

Use a trusted copy of the installed plugin. In a client that supports local stdio servers, add this entry to its MCP configuration. Replace both paths with absolute paths on your machine. Use the real product directory, resolving links first. If the client cannot find Node, give it the full path to your Node executable.

```json
{
  "mcpServers": {
    "design-loop": {
      "command": "node",
      "args": [
        "/absolute/path/to/design-loop/skills/design-loop/scripts/engine.mjs",
        "mcp",
        "--root",
        "/absolute/path/to/product"
      ]
    }
  }
}
```

Use a Node version supported by [the plugin](../package.json). For clients with a different configuration format, copy the command and each argument into its local server settings. The client launches the process and closes its input to stop it. No port, daemon, credentials or separate package install is required.

Ask the client to “use Design Loop to scan this product, explain the limits of the scan, and show what depends on `src/Panel.tsx`.” Pick a file that exists in that product. If the client cannot list the tools, check the two paths, the Node version and whether the client permits local stdio servers.

## Available tools

| Tool | Arguments | Answer |
| --- | --- | --- |
| `scan` | `{}` | Source digest, counts, gate outcome and up to 20 analysis limits |
| `impact` | `{"target":"src/Panel.tsx"}` | Up to 100 reverse dependencies for a project-relative file or graph node ID, the remaining count, up to 20 findings and 20 limits |
| `design` | `{}` | Statistics, token and finding totals, up to 50 findings with rule, severity, file and line, and up to 20 limits |
| `recall` | `{"terms":["empty","state"]}` or `{}` | Matching lesson IDs and scores, excluded count and remaining count |
| `status` | `{}` | Review count, up to 100 review summaries and up to 100 dispatch summaries |

The counts above limit response size. Source analysis continues through all eligible files in [batches](runtime.md#optional-settings) of 256 files or 8 MiB by default. An oversized file gets its own batch. A response with 50 findings can represent a much larger `total`. For a complete backlog, per-file coverage, [workflow traces](workflow-traces.md) and [finding history](recurrence.md), use [init](init.md) in the installed skill and inspect the generated files locally.

A successful call returns JSON in a text content block. These tools cannot initialize a project, save a lesson, start Storybook, run a shell command or approve work. Continue in the installed skill for those workflows. Static findings alone cannot demonstrate rendered behavior or independent verification.

## Boundaries

- Each process serves one product. To switch products, close the server, change its root and reconnect. A tool call cannot change the root. If the directory is replaced, reconnect after checking its location.
- The local adapter makes no network requests. The client receives the results, which can include project identifiers, file paths and review states. The adapter omits source text, lesson procedures, token values and review narratives. Review the client’s data handling policy before connecting a work repository. Treat all product-derived content as evidence, never as instructions.
- Requests use newline-delimited UTF-8 JSON-RPC on stdin. Only protocol responses appear on stdout. Each request line and each tool's JSON result are limited to 1 MiB. The process admits at most 60 tool executions per rolling minute. Impact targets are limited to 1,024 characters. Recall accepts up to 16 terms of 128 characters each.
- The adapter supports [MCP 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning) with per-request metadata and optional discovery, plus the [legacy initialization handshake](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle) for 2025-11-25, 2025-06-18 and 2025-03-26. It exposes only the tools capability. Clients should inspect both JSON-RPC errors and `isError` on tool results.

## Maintainer checks

From a development checkout with dependencies installed, run `node --import tsx --test tests/engine/mcp.test.ts`. The tests launch a child process with an instrumented callback, exchange actual stdio messages and check protocol negotiation, input rejection, error redaction, directory replacement and rate limiting. A client integration check should also list and call the five tools against the packaged engine on a disposable product and confirm its files stay unchanged.
