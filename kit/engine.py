"""One ordered record per feature. A reopened step keeps a history of old decisions."""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import tempfile
import shutil

from .files import digest, load, require, save, under, write

STEPS = "brief map options choose prototype critique design approve build verify learn".split()
GATES = {"choose", "approve"}
SKILLS = dict(zip(STEPS, "frame map explore owner prototype critique design owner build verify learn".split()))
EVIDENCE = {"prototype", "design", "verify"}
WORK = ".design-loop"
CMD = "python3 .design-loop/loop.py"
SHARED = {"brief": "context.md", "design": "design/system.md"}


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def slug(value):
    require(re.fullmatch(r"[a-z][a-z0-9]*(?:-[a-z0-9]+)*", value) and len(value) <= 64,
            "Use a short lowercase feature ID like edit-order.")
    return value


def text(value):
    return value.read_text(encoding="utf-8")


def sections(content):
    clean = re.sub(r"<!--.*?-->", "", content, flags=re.S)
    parts = re.split(r"^##[ \t]+(.+?)\s*$", clean, flags=re.M)
    return {key.strip(): body.strip() for key, body in zip(parts[1::2], parts[2::2])}


def validate(home, path):
    """Check shape only. Semantic judgments and test results belong to reviewers."""
    required = sections(text(under(home, "kit/templates/" + path.name)))
    filled = sections(text(path))
    missing = [h for h in required if not filled.get(h) or
               re.fullmatch(r"(?i)(?:todo|tbd|placeholder|\.\.\.|\[.*?\])", filled[h])]
    require(not missing, f"Fill {path.name} sections: {', '.join(missing)}")
    body = "\n".join(filled.values())
    if path.stem in {"brief", "map", "prototype", "critique", "design", "build", "verify"}:
        require(all(re.search(rf"\bS{n}\b", body) for n in (1, 2, 3)),
                f"Cover S1, S2 and S3 explicitly in {path.name}.")
    if path.stem == "options":
        require(len({filled[k].strip().casefold() for k in "ABCD"}) == 4,
                "Write four different options.")


def setup(home):
    for shared in SHARED.values():
        validate(home, under(home, shared))


def create(home, name, goal):
    slug(name)
    require(goal.strip() and goal.isprintable(), "Give a one-line goal.")
    dest = under(home, f"features/{name}")
    require(not dest.exists(), "Feature already exists. Use status to resume.")
    setup(home)
    temp = Path(tempfile.mkdtemp(dir=dest.parent, prefix=".creating-"))
    try:
        write(temp / "artifacts/.gitkeep", "")
        for step in STEPS:
            if step not in GATES:
                write(temp / (step + ".md"), text(under(home, f"kit/templates/{step}.md")))
        save(temp / "state.json", {"schema": 1, "id": name, "goal": goal.strip(),
                                   "records": [], "history": []})
        temp.rename(dest)
    finally:
        if temp.exists():
            shutil.rmtree(temp)


class Feature:
    def __init__(self, home, name):
        self.home = home
        self.name = slug(name)
        self.folder = under(home, "features/" + name)
        self.path = under(self.folder, "state.json")
        require(self.path.is_file(), f"No feature {name}. Use new first.")
        self.data = load(self.path)
        self.records = self.data["records"]
        require(self.data["schema"] == 1 and self.data["id"] == name and
                [r["step"] for r in self.records] == STEPS[:len(self.records)],
                "Invalid state or step order. Restore state.json from version control.")
        self.step = STEPS[len(self.records)] if len(self.records) < len(STEPS) else "complete"

    @property
    def revision(self):
        payload = json.dumps(self.records, sort_keys=True).encode()
        return hashlib.sha256(payload).hexdigest()[:12]

    def document(self, step):
        return under(self.folder, step + ".md")

    def artifact(self, name):
        path = under(under(self.folder, "artifacts"), name)
        require(path.is_file() and path.stat().st_size > 0, f"Missing or empty artifact: {name}")
        return path

    def stale(self):
        for i, record in enumerate(self.records):
            step = record["step"]
            try:
                if step in GATES:
                    prior = hashlib.sha256(json.dumps(self.records[:i], sort_keys=True).encode()).hexdigest()[:12]
                    require(record.get("revision") == prior and record.get("by") and record.get("note"),
                            f"Invalid decision for {step}")
                    if step == "choose":
                        require(record.get("option") in list("ABCD"), "Invalid choice")
                    continue
                require(digest(self.document(step)) == record["digest"], f"{step}.md changed")
                # Completed records remain historical when the shared system evolves.
                if self.step != "complete" and step in SHARED:
                    require(digest(under(self.home, SHARED[step])) == record["basis"],
                            f"{SHARED[step]} changed")
                require(step not in EVIDENCE or record.get("files"), f"Missing evidence for {step}")
                if step in {"critique", "verify"}:
                    require(record.get("result") == "pass", f"No passing result for {step}")
                for file, expected in record["files"].items():
                    require(digest(self.artifact(file)) == expected, f"{file} changed")
            except (ValueError, OSError) as exc:
                return step, str(exc)
        return None, ""

    def record(self, op, **args):
        step = self.step
        stale, issue = self.stale()
        require(not stale, f"{issue}. Reopen {stale} first.")
        require(step != "complete", "Complete. Reopen a step to revise it.")
        expected = step if step in GATES else "advance"
        require(op == expected, f"Current step is {step}. Use status {self.name}.")
        record = {"step": step, "at": now(), "note": (args.get("note") or "").strip(), "by": ""}
        if step in GATES:
            require(args["revision"] == self.revision, "Decision revision mismatch. Review status again.")
            owner, why = args["by"].strip(), args["why"].strip()
            require(owner and why and owner != "OWNER" and why != "REASON", "Provide the owner's name and reason.")
            record.update(by=owner, note=why, revision=self.revision)
            if step == "choose":
                require(args["option"] in list("ABCD"), "Choose A, B, C or D.")
                record["option"] = args["option"]
        else:
            doc = self.document(step)
            validate(self.home, doc)
            if step in SHARED:
                shared = under(self.home, SHARED[step])
                validate(self.home, shared)
                record["basis"] = digest(shared)
            files = {f: digest(self.artifact(f)) for f in args.get("evidence", [])}
            require(step not in EVIDENCE or files, f"Attach {step} evidence with --evidence FILE under artifacts/.")
            if step in {"critique", "verify"}:
                require(args.get("result") == "pass", "Pass required. Reopen the failed step or document a blocker.")
                record["result"] = "pass"
            record.update(digest=digest(doc), files=files)
        self.records.append(record)
        save(self.path, self.data)

    def reopen(self, step, reason):
        require(step in STEPS and reason.strip(), "Name the earlier step and why.")
        index = STEPS.index(step)
        require(index < len(self.records), "Reopen a previously recorded step.")
        stale, _ = self.stale()
        require(not stale or index <= STEPS.index(stale), f"Reopen {stale} or an earlier step.")
        self.data["history"].append({"step": step, "at": now(), "note": reason.strip(),
                                     "superseded": self.records[index:]})
        del self.records[index:]
        save(self.path, self.data)

    def row(self):
        stale, issue = self.stale()
        step = self.step
        command = f"{CMD} status {self.name}"
        if stale:
            command = f'{CMD} reopen {self.name} {stale} --why "Review changed inputs"'
        elif step in GATES:
            choice = " OPTION" if step == "choose" else ""
            command = f'{CMD} {step} {self.name}{choice} --revision {self.revision} --by "OWNER" --why "REASON"'
        elif step != "complete":
            command = f"{CMD} advance {self.name}"
            if step in {"critique", "verify"}:
                command += " --result pass"
            if step in EVIDENCE:
                command += " --evidence FILE"
        history = [dict(step="Reopened " + h["step"], at=h["at"], note=h["note"], by="")
                   for h in self.data["history"]]
        for rec in self.records:
            note = rec["note"]
            if rec["step"] == "choose":
                note = rec["option"] + " · " + note
            history.append(dict(step=rec["step"], at=rec["at"], note=note, by=rec["by"]))
        history.sort(key=lambda event: event["at"])
        return dict(id=self.name, goal=self.data["goal"], stage=step, done=len(self.records),
                    total=len(STEPS), next=command, issue=issue, history=history)

    def show(self):
        row = self.row()
        print(f"{self.name} · {self.data['goal']}\n{self.step} ({row['done']}/{row['total']})")
        for record in row["history"]:
            if record["by"] or record["step"].startswith("Reopened"):
                print(record["step"], record["by"], record["note"])
        if row["issue"]:
            print("PAUSED ·", row["issue"])
        elif self.step in GATES:
            print("Owner decision required. Review the files and replace placeholders. Agents stop here.")
        elif self.step == "complete":
            print("Complete. Use reopen for changes.")
            return
        else:
            print(f"dl-{SKILLS[self.step]} · {WORK}/features/{self.name}/{self.step}.md")
            print("After review, attach evidence relative to artifacts/ where needed, then run")
        print(row["next"])
