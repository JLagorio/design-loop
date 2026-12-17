#!/usr/bin/env python3
"""CLI for Design Loop. Run from the toolkit to install or an app to work."""
import argparse
from pathlib import Path
import sys

from kit import board, installer
from kit.engine import CMD, Feature, STEPS, WORK, create, setup
from kit.files import VERSION, load, require, under, write

ROOT = Path(__file__).resolve().parent
SAMPLES = {
    "repair-desk": ("Fieldwork Camera Service", "assign-repair", "Assign a repair to an eligible technician"),
    "field-notes": ("Field Notes", "capture-sighting", "Finish an interrupted wildlife note offline")
}


def parser():
    main = argparse.ArgumentParser(description=__doc__)
    main.add_argument("--version", action="version", version=VERSION)
    commands = main.add_subparsers(dest="command", required=True)
    for op in ("init", "upgrade"):
        p = commands.add_parser(op, help=f"{op} the toolkit in a target app")
        p.add_argument("target", type=Path)
        p.add_argument("--dry-run", action="store_true")
        if op == "init":
            p.add_argument("--name")
            p.add_argument("--agent", choices=installer.AGENTS, default="both")
    demo = commands.add_parser("demo", help="create an isolated working example from the source repo")
    demo.add_argument("example", choices=SAMPLES)
    demo.add_argument("target", type=Path)
    commands.add_parser("board", help="write the local .design-loop/board.html snapshot")
    check = commands.add_parser("check", help="validate setup, step order and previously recorded evidence")
    check.add_argument("id", nargs="?")
    check.add_argument("--complete", action="store_true", help="fail if any selected feature is unfinished")
    status = commands.add_parser("status", help="show current step, decisions and next command")
    status.add_argument("id", nargs="?")
    new = commands.add_parser("new", help="start a feature after setup")
    new.add_argument("id")
    new.add_argument("--goal", required=True)
    advance = commands.add_parser("advance", help="record the current non-owner step after review")
    advance.add_argument("id")
    advance.add_argument("--note")
    advance.add_argument("--evidence", action="append", default=[], metavar="FILE",
                         help="file relative to this feature's artifacts folder, repeatable")
    advance.add_argument("--result", choices=["pass"], help="explicit attestation for critique and verify")
    for op in ("choose", "approve"):
        gate = commands.add_parser(op, help=f"owner only · {op} the reviewed revision")
        gate.add_argument("id")
        if op == "choose":
            gate.add_argument("option", choices=list("ABCD"))
        gate.add_argument("--revision", required=True)
        gate.add_argument("--by", required=True)
        gate.add_argument("--why", required=True)
    reopen = commands.add_parser("reopen", help="invalidate a recorded step and its successors, keeping the history")
    reopen.add_argument("id")
    reopen.add_argument("step", choices=STEPS)
    reopen.add_argument("--why", required=True)
    return main


def demo(example, target):
    source = ROOT / "examples" / example
    require(source.is_dir(), "Run demo from the source repository.")
    require(not target.exists(), "Choose a new demo directory.")
    title, name, goal = SAMPLES[example]
    installer.install(target, title, "manual")
    home = target.resolve() / WORK
    for file in ("context.md", "system.md"):
        write(home / (file if file == "context.md" else "design/system.md"), (source / file).read_bytes())
    create(home, name, goal)
    for step in ("brief", "map", "options"):
        feature = Feature(home, name)
        write(feature.document(step), (source / (step + ".md")).read_bytes())
        evidence = []
        if example == "field-notes" and step == "options":
            artifact = feature.folder / "artifacts/options.html"
            write(artifact, (source / "options.html").read_bytes())
            evidence = ["options.html"]
            print("Open", artifact)
        feature.record("advance", evidence=evidence)
    if example == "repair-desk":
        feature = Feature(home, name)
        feature.record("choose", option="A", revision=feature.revision, by="Demo owner (simulated)",
                       why="Keep the waiting list in view when comparing technician capacity.")
        feature = Feature(home, name)
        write(feature.document("prototype"), (source / "prototype.md").read_bytes())
        write(feature.folder / "artifacts/prototype.html", (source / "prototype.html").read_bytes())
        feature.record("advance", evidence=["prototype.html"])
        print("Open", feature.folder / "artifacts/prototype.html")
    feature = Feature(home, name)
    write(home / "board.html", board.render(title, [feature.row()]))
    print("Open", home / "board.html")
    print("Run commands from", target.resolve())
    feature.show()


def selected(home, name):
    if name:
        return [Feature(home, name)]
    folder = under(home, "features")
    require(folder.is_dir(), "Missing features directory.")
    return [Feature(home, p.name) for p in sorted(folder.iterdir())
            if p.is_dir() and not p.name.startswith(".")]


def main(args):
    op = args.command
    if op in ("init", "upgrade", "demo"):
        require(ROOT.name != WORK, "Run installer and demo commands from the source repo.")
        if op == "demo":
            return demo(args.example, args.target.expanduser())
        return installer.install(args.target, getattr(args, "name", None), getattr(args, "agent", None),
                                 upgrade=op == "upgrade", preview=args.dry_run)
    home = under(Path.cwd(), WORK)
    require((home / "install.json").is_file(), f"Run {CMD} from an initialized app root.")
    if op == "new":
        create(home, args.id, args.goal)
    elif op == "check":
        setup(home)
        features = selected(home, args.id)
        require(not args.complete or features, "No features to check.")
        for feature in features:
            stale, reason = feature.stale()
            require(not stale, f"{feature.name}: {reason}. Reopen {stale}.")
            require(not args.complete or feature.step == "complete",
                    f"{feature.name} still at {feature.step}.")
        print(f"OK · setup and recorded steps checked for {len(features)} feature(s).")
        return
    elif op == "board":
        title = load(under(home, "install.json"))["name"]
        rows = [f.row() for f in selected(home, None)]
        out = under(home, "board.html")
        write(out, board.render(title, rows))
        print(f"Snapshot · {out}")
        return
    elif op == "status":
        features = selected(home, args.id)
        if not features:
            print("No features. Run dl-setup and dl-system, then new.")
        for feature in features:
            feature.show()
        return
    elif op == "reopen":
        Feature(home, args.id).reopen(args.step, args.why)
    else:
        Feature(home, args.id).record(op, **vars(args))
    Feature(home, args.id).show()


if __name__ == "__main__":
    try:
        main(parser().parse_args())
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print(f"Design Loop: {exc}", file=sys.stderr)
        sys.exit(1)
