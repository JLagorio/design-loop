"""Exercise the public CLI as a user would, including Git's empty-directory behavior."""
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from kit.board import render

ROOT = Path(__file__).resolve().parents[1]


class CommandTests(unittest.TestCase):
    def setUp(self):
        scratch = TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.temp = Path(scratch.name)
        self.app = self.temp / "Tiny test app"

    def cli(self, *args, cwd=ROOT, ok=True):
        script = "loop.py" if cwd == ROOT else ".design-loop/loop.py"
        run = subprocess.run([sys.executable, script, *args], cwd=cwd, capture_output=True,
                             text=True, encoding="utf-8", timeout=15)
        self.assertEqual(run.returncode, 0 if ok else 1, run.stdout + run.stderr)
        return run.stdout if ok else run.stderr

    def test_wireframes_and_owner_selection(self):
        out = self.cli("demo", "field-notes", self.app)
        self.assertIn("choose (3/11)", out)
        revision = re.search(r"--revision ([0-9a-f]+)", out).group(1)
        self.assertIn("Current step is choose", self.cli("advance", "capture-sighting", cwd=self.app, ok=False))
        self.assertIn("prototype (4/11)", self.cli("choose", "capture-sighting", "B", "--by", "Jo",
            "--why", "Resume directly", "--revision", revision, cwd=self.app))
        self.cli("check", cwd=self.app)
        self.cli("check", "--complete", cwd=self.app, ok=False)
        self.cli("board", cwd=self.app)
        page = (self.app / ".design-loop/board.html").read_text(encoding="utf-8")
        self.assertIn("Resume directly", page)
        self.assertNotIn("repair-desk", page)
        artifact = self.app / ".design-loop/features/capture-sighting/artifacts/options.html"
        artifact.write_text("Revised sketches", encoding="utf-8")
        self.assertIn("Reopen options", self.cli("check", cwd=self.app, ok=False))
        self.assertIn("options (2/11)", self.cli("reopen", "capture-sighting", "options",
                                               "--why", "New layouts", cwd=self.app))

    def test_repair_demo_pauses_for_review(self):
        out = self.cli("demo", "repair-desk", self.app)
        self.assertIn("critique (5/11)", out)
        self.cli("check", cwd=self.app)
        feature = self.app / ".design-loop/features/assign-repair"
        self.assertEqual((feature / "artifacts/prototype.html").read_bytes(),
                         (ROOT / "examples/repair-desk/prototype.html").read_bytes())
        self.cli("demo", "repair-desk", self.app, ok=False)
        self.assertIn("critique", self.cli("status", "assign-repair", cwd=self.app))

    def test_skill_inventory_and_adapters(self):
        self.cli("init", self.app, "--agent", "both")
        skills = list((ROOT / "kit/skills").glob("*/SKILL.md"))
        self.assertEqual(len(skills), 13)
        for path in skills:
            payload = path.read_text(encoding="utf-8")
            self.assertTrue(payload.startswith(f"---\nname: {path.parent.name}\ndescription: "))
            self.assertIn("\n---\n", payload)
            for folder in (".agents", ".claude"):
                self.assertEqual((self.app / folder / "skills" / path.parent.name / "SKILL.md").read_bytes(),
                                 path.read_bytes())
        self.assertIn("Fill context.md", self.cli("check", cwd=self.app, ok=False))
        self.assertFalse((self.app / "examples").exists())
        self.assertFalse((self.app / "AGENTS.md").exists())

    @unittest.skipUnless(shutil.which("git"), "Requires git")
    def test_installed_project_survives_a_fresh_clone(self):
        self.cli("init", self.app, "--agent", "manual")
        home = self.app / ".design-loop"
        example = ROOT / "examples/field-notes"
        shutil.copyfile(example / "context.md", home / "context.md")
        shutil.copyfile(example / "system.md", home / "design/system.md")

        def clone(source, target):
            def git(*args):
                subprocess.run(["git", "-C", source, *args], capture_output=True, check=True, timeout=10)
            git("add", ".")
            git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-m", "Snapshot")
            git("clone", "--local", ".", target)

        subprocess.run(["git", "init", "-q", self.app], check=True)
        copy = self.temp / "copy"
        clone(self.app, copy)
        self.cli("new", "new-task", "--goal", "Capture safely", cwd=copy)
        final = self.temp / "final"
        clone(copy, final)
        self.assertTrue((final / ".design-loop/features/new-task/artifacts").is_dir())
        self.cli("check", cwd=final)
        self.cli("upgrade", final, "--dry-run")

    def test_board_escapes_text(self):
        raw = "<img src=x onerror=alert(1)>"
        html = render(raw, [dict(id="choice", issue="", stage="choose", done=3, total=11,
                                 goal=raw, next=raw, history=[dict(step="map", at="", by=raw, note=raw)])])
        self.assertNotIn(raw, html)
        self.assertIn("&lt;img", html)
        self.assertIn("Content-Security-Policy", html)


if __name__ == "__main__":
    unittest.main()
