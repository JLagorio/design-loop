"""Exercise the installer and workflow using disposable applications only."""
from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
import unittest

from kit.engine import Feature, create
from kit.installer import install


def fill(path, cases="S1 S2 S3"):
    """Supply a distinct synthetic answer to each heading of a blank template."""
    source = path.read_text(encoding="utf-8")
    body = re.sub(r"^## (.+)$", rf"## \1\nSample for \1. {cases}", source, flags=re.M)
    path.write_text(body, encoding="utf-8")


class DisposableApp(unittest.TestCase):
    def setUp(self):
        scratch = TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)
        self.app = self.root / "Sample app"
        self.home = self.app / ".design-loop"

    def install(self, **kwargs):
        with redirect_stdout(StringIO()):
            install(self.app, **kwargs)

    def symlink(self, link, target):
        try:
            link.symlink_to(target, target_is_directory=target.is_dir())
        except (OSError, NotImplementedError):
            self.skipTest("Symlink creation unavailable on this host")


class InstallerTests(DisposableApp):
    def test_preview_is_read_only(self):
        self.install(preview=True)
        self.assertFalse(self.app.exists())

    def test_collision_prevents_all_writes(self):
        host = self.app / ".claude/skills/dl-frame/SKILL.md"
        host.parent.mkdir(parents=True)
        host.write_bytes(b"Keep me")
        with self.assertRaises(ValueError):
            self.install()
        self.assertEqual(host.read_bytes(), b"Keep me")
        self.assertFalse(self.home.exists())
        self.assertFalse((self.app / ".agents").exists())

    def test_symlink_in_managed_destination(self):
        self.app.mkdir()
        other = self.root / "other"
        other.mkdir()
        self.symlink(self.app / ".agents", other)
        with self.assertRaises(ValueError):
            self.install()
        self.assertEqual(list(other.iterdir()), [])
        self.assertFalse(self.home.exists())

    def test_independent_apps_and_agent_adapters(self):
        self.install(agent="claude")
        (self.home / "context.md").write_bytes(b"First app only")
        other = self.root / "another-project"
        with redirect_stdout(StringIO()):
            install(other, agent="codex")
        self.assertTrue((self.app / ".claude/skills/dl-frame/SKILL.md").is_file())
        self.assertFalse((self.app / ".agents").exists())
        self.assertTrue((other / ".agents/skills/dl-frame/SKILL.md").is_file())
        self.assertFalse((other / ".claude").exists())
        self.assertNotIn(b"First app only", (other / ".design-loop/context.md").read_bytes())

    def test_upgrade_restores_missing_files_and_respects_customizations(self):
        self.install()
        context = self.home / "context.md"
        context.write_bytes(b"Existing product decisions")
        managed = self.home / "kit/engine.py"
        original = managed.read_bytes()
        managed.unlink()
        self.install(upgrade=True)
        self.assertEqual(managed.read_bytes(), original)
        self.assertEqual(context.read_bytes(), b"Existing product decisions")
        managed.write_bytes(b"Local edit")
        with self.assertRaises(ValueError):
            self.install(upgrade=True)
        self.assertEqual(managed.read_bytes(), b"Local edit")

    def test_setup_requires_both_documents(self):
        self.install(agent="manual")
        for path in ("context.md", "design/system.md"):
            with self.assertRaises(ValueError):
                create(self.home, "sample", "Test onboarding")
            fill(self.home / path)
        create(self.home, "sample", "Test onboarding")
        self.assertEqual(Feature(self.home, "sample").step, "brief")


class WorkflowTests(DisposableApp):
    steps = "brief map options choose prototype critique design approve build verify learn".split()

    def setUp(self):
        super().setUp()
        self.install(agent="manual")
        fill(self.home / "context.md")
        fill(self.home / "design/system.md")
        create(self.home, "add-note", "Capture a note")
        self.folder = self.home / "features/add-note"
        self.artifacts = self.folder / "artifacts"

    def current(self):
        return Feature(self.home, "add-note")

    def reach(self, target):
        # Reload after every transition as separate CLI invocations would.
        while self.current().step != target:
            f = self.current()
            step = f.step
            self.assertIn(step, self.steps)
            if step in ("choose", "approve"):
                f.record(step, option="B", by="Ari", why="Retains focus", revision=f.revision)
            else:
                fill(f.document(step))
                kwargs = {}
                if step in ("prototype", "design", "verify"):
                    file = step + ".txt"
                    (self.artifacts / file).write_text(step, encoding="utf-8")
                    kwargs["evidence"] = [file]
                if step in ("critique", "verify"):
                    kwargs["result"] = "pass"
                f.record("advance", **kwargs)

    def test_complete_workflow(self):
        self.reach("complete")
        f = self.current()
        self.assertEqual([rec["step"] for rec in f.records], self.steps)
        self.assertEqual(f.row()["issue"], "")
        self.assertEqual(f.row()["done"], f.row()["total"])
        with self.assertRaises(ValueError):
            f.record("advance")
        (self.home / "design/system.md").write_bytes(b"Later design conventions")
        self.assertEqual(self.current().row()["issue"], "")

    def test_out_of_order_record_is_rejected(self):
        self.reach("choose")
        state = self.folder / "state.json"
        record = json.loads(state.read_text(encoding="utf-8"))
        record["records"].pop(1)
        state.write_text(json.dumps(record), encoding="utf-8")
        with self.assertRaises(ValueError):
            self.current()

    def test_evidence_required_at_each_review_boundary(self):
        for step in ("prototype", "design", "verify"):
            self.reach(step)
            fill(self.folder / (step + ".md"))
            with self.subTest(step=step), self.assertRaises(ValueError):
                self.current().record("advance", result="pass")
            self.assertEqual(self.current().step, step)

    def test_reject_duplicate_and_invalid_feature_names(self):
        for name in ("add-note", "../other", "bad/name", "x" * 65, "feature\n"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                create(self.home, name, "Test")
        self.assertEqual(self.current().data["goal"], "Capture a note")

    def test_incomplete_and_missing_scenarios(self):
        with self.assertRaises(ValueError):
            self.current().record("advance")
        fill(self.folder / "brief.md", "S1 S2 S30")
        with self.assertRaises(ValueError):
            self.current().record("advance")
        self.assertEqual(self.current().step, "brief")

    def test_duplicate_options_rejected(self):
        self.reach("options")
        path = self.folder / "options.md"
        fill(path)
        path.write_bytes(path.read_bytes().replace(b"Sample for D.", b"Sample for A."))
        with self.assertRaises(ValueError):
            self.current().record("advance")

    def test_gates_require_current_revision_and_identified_owner(self):
        for step in ("choose", "approve"):
            self.reach(step)
            f = self.current()
            with self.assertRaises(ValueError):
                f.record("advance")
            args = dict(option="B", by="Ari", why="Fewer interruptions", revision=f.revision)
            invalid = [dict(revision="outdated"), dict(by="OWNER"), dict(why=" ")]
            if step == "choose":
                invalid.append(dict(option="E"))
            for bad in invalid:
                with self.subTest(step=step, bad=bad), self.assertRaises(ValueError):
                    self.current().record(step, **{**args, **bad})
            self.assertEqual(self.current().step, step)

    def test_reopen_preserves_old_decisions_and_requires_new_approval(self):
        self.reach("build")
        old = self.current().records[-1]
        (self.artifacts / "design.txt").write_bytes(b"New direction")
        self.assertEqual(self.current().stale()[0], "design")
        with self.assertRaises(ValueError):
            self.current().reopen("approve", "Skip review")
        self.current().reopen("design", "Revise hierarchy")
        f = self.current()
        self.assertEqual(f.data["history"][-1]["superseded"][-1], old)
        f.record("advance", evidence=["design.txt"])
        self.assertEqual(self.current().step, "approve")
        with self.assertRaises(ValueError):
            self.current().record("approve", by="Ari", why="Original", revision=old["revision"])

    def test_changed_shared_or_feature_inputs_block_progress(self):
        self.reach("build")
        fill(self.folder / "build.md")
        for path, step in ((self.home / "context.md", "brief"),
                           (self.home / "design/system.md", "design"),
                           (self.folder / "map.md", "map")):
            with self.subTest(path=path):
                original = path.read_bytes()
                path.write_bytes(original + b"Changed")
                self.assertEqual(self.current().stale()[0], step)
                with self.assertRaises(ValueError):
                    self.current().record("advance")
                path.write_bytes(original)

    def test_evidence_required_and_confined_to_artifacts(self):
        self.reach("prototype")
        fill(self.folder / "prototype.md")
        (self.artifacts / "empty.txt").touch()
        for files in (["empty.txt"], ["missing.txt"], ["../brief.md"],
                      [str(self.folder / "brief.md")]):
            with self.subTest(files=files), self.assertRaises(ValueError):
                self.current().record("advance", evidence=files)
        self.assertEqual(self.current().step, "prototype")

    def test_symlink_cannot_replace_recorded_evidence(self):
        self.reach("critique")
        file = self.artifacts / "prototype.txt"
        copy = self.root / "outside.txt"
        file.rename(copy)
        self.symlink(file, copy)
        self.assertEqual(self.current().stale()[0], "prototype")

    def test_reviews_require_a_pass(self):
        for step in ("critique", "verify"):
            self.reach(step)
            fill(self.folder / (step + ".md"))
            with self.assertRaises(ValueError):
                self.current().record("advance", evidence=["prototype.txt"], result="fail")
            self.assertEqual(self.current().step, step)


if __name__ == "__main__":
    unittest.main()
