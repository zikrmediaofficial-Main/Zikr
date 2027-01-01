#!/usr/bin/env python3
"""The migration ledger prints four numbers and two lists, and fails on exactly one of them.

Why this exists. On 2026-12-31 the repository held a migration the database had never recorded, and
nothing in the repository compared the two lists: the coverage check that does compare them had no
report anyone could read in a green run, and it ran on a schedule and on a release, never on the pull
request that adds a migration. So the ledger is asserted here on what it prints, not on what it knows:
a check whose output cannot tell "nothing is missing" from "nothing was compared" is the defect this
file is about.
"""
import importlib.util
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
SCRIPT = os.path.join(REPO, "scripts", "verify-production-migration-coverage.py")

spec = importlib.util.spec_from_file_location("migration_coverage", SCRIPT)
coverage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(coverage)


class LedgerReport(unittest.TestCase):
    def test_a_repository_file_with_no_recorded_version_fails_and_is_named(self):
        everything = {"20261231180002": ["20261231180002_narrative_corpus_reseed_prophets.sql"]}
        lines, code = coverage.ledger_report(everything, everything, {"20261231180000"}, "whole repository")
        text = "\n".join(lines)
        self.assertEqual(code, 1, "a file the repository ships and production never recorded must fail the run")
        self.assertIn("repository files with NO recorded version: 1", text)
        self.assertIn("20261231180002_narrative_corpus_reseed_prophets.sql", text)
        self.assertIn("recorded versions with NO repository file: 1", text, "both lists are printed on a failure too")

    def test_a_recorded_version_with_no_file_is_printed_and_does_not_fail(self):
        everything = {"20260101000000": ["20260101000000_first.sql"]}
        lines, code = coverage.ledger_report(everything, everything, {"20260101000000", "20250101000000"}, "whole repository")
        text = "\n".join(lines)
        self.assertEqual(code, 0, "history the repository does not carry is not a failure")
        self.assertIn("recorded versions with NO repository file: 1", text)
        self.assertIn("20250101000000", text)

    def test_a_clean_ledger_still_prints_its_four_numbers(self):
        everything = {"20260101000000": ["20260101000000_first.sql"]}
        lines, code = coverage.ledger_report(everything, everything, {"20260101000000"}, "whole repository")
        text = "\n".join(lines)
        self.assertEqual(code, 0)
        self.assertIn("1 version(s) in the repository, 1 checked, 1 recorded", text)
        self.assertIn("repository files with NO recorded version: 0", text)
        self.assertIn("recorded versions with NO repository file: 0", text)

    def test_a_scoped_run_still_names_history_outside_the_scope(self):
        # The release gate checks only the migrations a release ships. History the database records
        # outside that scope is still "recorded with no file" only if the repository truly lacks it,
        # so the second list is computed against every file, not against the scoped subset.
        everything = {"20260101000000": ["a.sql"], "20260102000000": ["b.sql"]}
        checked = {"20260102000000": ["b.sql"]}
        lines, code = coverage.ledger_report(everything, checked, {"20260102000000", "20250101000000"}, "migrations changed since deadbeef")
        text = "\n".join(lines)
        self.assertEqual(code, 0)
        self.assertIn("recorded versions with NO repository file: 1", text)
        self.assertNotIn("a.sql", text, "a file outside the checked scope is not reported as missing")


class TheWorkflowRunsIt(unittest.TestCase):
    def setUp(self):
        with open(os.path.join(REPO, ".github", "workflows", "migration-coverage-full-sweep.yml"), encoding="utf-8") as handle:
            self.workflow = handle.read()

    def test_it_runs_on_pull_requests_that_touch_migrations(self):
        self.assertIn("pull_request:", self.workflow)
        self.assertIn("supabase/migrations/**", self.workflow)

    def test_a_pull_request_compares_the_base_branch_files(self):
        self.assertIn("MIGRATION_FILES_FROM:", self.workflow, "a pull request must compare the base branch's files")
        self.assertIn("origin/${{ github.base_ref }}", self.workflow)
        self.assertIn("git fetch", self.workflow, "the base ref has to be fetched before it can be listed")

    def test_a_pull_request_does_not_open_an_issue(self):
        self.assertIn("steps.coverage.outcome != 'success' && github.event_name != 'pull_request'", self.workflow)

    def test_a_fork_pull_request_does_not_report_a_ledger_it_cannot_read(self):
        self.assertIn("github.event.pull_request.head.repo.full_name == github.repository", self.workflow)


if __name__ == "__main__":
    unittest.main(verbosity=2)
