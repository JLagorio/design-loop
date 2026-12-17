"""Copy a clean toolkit into a host project. Never read a sample's app context."""
from pathlib import Path

from .files import VERSION, digest, load, require, save, under, write

SOURCE = Path(__file__).resolve().parents[1]
HOME = ".design-loop"
AGENTS = {"codex": [".agents"], "claude": [".claude"],
          "both": [".agents", ".claude"], "manual": []}


def plan(agent):
    paths = [SOURCE / "loop.py", *sorted((SOURCE / "kit").glob("*.py")),
             *sorted((SOURCE / "kit/templates").glob("*.md"))]
    skills = sorted((SOURCE / "kit/skills").glob("dl-*/SKILL.md"))
    require(skills and (SOURCE / "kit/templates/context.md").is_file(), "Incomplete toolkit.")
    files = {f"{HOME}/{p.relative_to(SOURCE).as_posix()}": p for p in paths + skills}
    for base in AGENTS[agent]:
        for skill in skills:
            files[f"{base}/skills/{skill.parent.name}/SKILL.md"] = skill
    return files


def install(target, name=None, agent=None, upgrade=False, preview=False):
    root = Path(target).expanduser().resolve()
    require(root != SOURCE, "Choose an application directory outside the toolkit itself.")
    require(not root.exists() or root.is_dir(), "Target must be a directory.")
    home = under(root, HOME)
    manifest = under(root, HOME + "/install.json")
    old = {}
    if upgrade:
        require(manifest.is_file(), "No existing installation in this app.")
        previous = load(manifest)
        require(previous.get("schema") == 1, "Unsupported installation schema.")
        name, agent, old = previous["name"], previous["agent"], previous["files"]
    else:
        require(not home.exists(), "Existing .design-loop. Use upgrade for a managed installation.")
        name = (name or root.name).strip()
        require(name and name.isprintable(), "Provide a project name on one line.")
        agent = agent or "both"

    files = plan(agent)
    # Never treat arbitrary entries in an app's manifest as paths to copy or delete.
    conflicts = []
    changes = {}
    for key, src in files.items():
        dest = under(root, key)
        if any(not p.is_dir() for p in dest.parents if p.exists()):
            conflicts.append(key)
        elif dest.exists():
            if key not in old or not dest.is_file() or digest(dest) != old[key]:
                conflicts.append(key)
            elif digest(src) != old[key]:
                changes[key] = src
        else:
            changes[key] = src
    require(not conflicts, "Local changes or collisions. No files written:\n  " + "\n  ".join(conflicts))
    if not upgrade:
        changes[HOME + "/context.md"] = SOURCE / "kit/templates/context.md"
        changes[HOME + "/design/system.md"] = SOURCE / "kit/templates/system.md"
    if preview:
        print("Preview only. Destination", root)
        print("\n".join(changes) or "No managed file changes.")
        return
    for key, src in changes.items():
        write(under(root, key), src.read_bytes())
    if not upgrade:
        write(home / "features/.gitkeep", "")
        write(home / ".gitignore", "__pycache__/\n*.pyc\nboard.html\n")
        write(home / ".gitattributes", "*.md text eol=lf\n*.py text eol=lf\n*.json text eol=lf\nfeatures/*/artifacts/** -text\n")
    save(manifest, {"schema": 1, "version": VERSION, "name": name, "agent": agent,
                    "files": {key: digest(src) for key, src in files.items()}})
    print(f"Design Loop {VERSION} · {name} · {agent} · {len(changes)} files copied to {root}")
    if not upgrade:
        print("Start with dl-setup, then dl-system. Run python3 .design-loop/loop.py check from the app root.")
