import {
  EnvironmentId,
  type GitHubActionsJob,
  type GitHubActionsRun,
  ProjectId,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { actionsSearchFromUrl } from "./actionsSearch.logic";
import {
  actionStatus,
  type ActionsRunRow,
  attentionFirst,
  failurePrompt,
  groupRuns,
  matchesRunQuery,
  parseLogLines,
} from "./githubActions.logic";

const row = (patch: Partial<GitHubActionsRun>): ActionsRunRow => ({
  repository: {
    environmentId: EnvironmentId.make("environment"),
    projectId: ProjectId.make("project"),
    repositoryKey: "github.com/octo/repo",
    name: "octo/repo",
  },
  run: {
    id: 1,
    number: 8,
    attempt: 1,
    name: "CI",
    title: "Cache the build",
    event: "push",
    branch: "feature/cache",
    commit: "abc1234",
    pullRequests: [7],
    status: "completed",
    conclusion: "failure",
    createdAt: "2026-12-23T12:00:00Z",
    startedAt: null,
    updatedAt: "2026-12-23T12:05:00Z",
    actor: { login: "octocat", avatarUrl: null },
    workflowId: 5,
    workflowPath: ".github/workflows/ci.yml",
    url: "https://github.com/octo/repo/actions/runs/1",
    ...patch,
  },
});

describe("GitHub Actions runs", () => {
  it("tells queued, running and finished work apart", () => {
    expect(actionStatus({ status: "queued", conclusion: null })).toBe("queued");
    expect(actionStatus({ status: "in_progress", conclusion: null })).toBe("pending");
    expect(actionStatus({ status: "waiting", conclusion: null })).toBe("action-required");
    expect(actionStatus({ status: "completed", conclusion: "timed_out" })).toBe("failure");
    expect(actionStatus({ status: "completed", conclusion: "stale" })).toBe("neutral");
  });

  it("groups unfinished runs first, then by local day, newest first", () => {
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
    const groups = groupRuns(
      [
        row({ id: 1, createdAt: at(20, 9) }),
        row({ id: 2, createdAt: at(23, 1) }),
        row({ id: 3, createdAt: at(22, 23) }),
        row({ id: 4, createdAt: at(20, 9), status: "in_progress", conclusion: null }),
        // A second attempt counts from when it started.
        row({ id: 5, createdAt: at(20, 9), startedAt: at(23, 2) }),
      ],
      new Date(2026, 11, 23, 12).getTime(),
    );
    expect(groups.map((group) => [group.key, group.rows.map(({ run }) => run.id)])).toEqual([
      ["running", [4]],
      ["today", [5, 2]],
      ["yesterday", [3]],
      ["earlier", [1]],
    ]);
  });

  it("searches every word across what a row shows", () => {
    expect(matchesRunQuery(row({}), "octocat CACHE")).toBe(true);
    expect(matchesRunQuery(row({}), "#7")).toBe(true);
    expect(matchesRunQuery(row({}), "octocat release")).toBe(false);
  });

  it("puts failures first and otherwise keeps the order", () => {
    const outcomes = ["success", "skipped", "failure"].map((conclusion) => ({
      status: "completed",
      conclusion,
    }));
    expect(attentionFirst(outcomes).map((item) => item.conclusion)).toEqual([
      "failure",
      "success",
      "skipped",
    ]);
  });

  it("reads log markers and quotes the lines around the last error", () => {
    const lines = parseLogLines(
      [
        "##[group]Run tests",
        "```",
        "##[endgroup]",
        "##[error]Exit code 1",
        ...Array.from({ length: 40 }, (_, index) => `cleanup ${index}`),
      ].join("\n"),
    );
    expect(lines.slice(0, 3)).toEqual([
      { text: "Run tests", tone: "heading" },
      { text: "```", tone: "plain" },
      { text: "Exit code 1", tone: "error" },
    ]);
    const job: GitHubActionsJob = {
      id: 2,
      name: "Test",
      status: "completed",
      conclusion: "failure",
      startedAt: null,
      completedAt: null,
      steps: [],
      url: null,
    };
    const prompt = failurePrompt({ row: row({}), job, lines });
    expect(prompt).toContain("Exit code 1");
    expect(prompt).toContain("cleanup 1\n````");
    expect(prompt).not.toContain("cleanup 2");
  });

  it("drops search values a link should not carry", () => {
    expect(
      actionsSearchFromUrl({ runStatus: "nope", openRun: -1, runQuery: 12, runWorkflow: " " }),
    ).toEqual({
      runQuery: "12",
      runStatus: undefined,
      runWorkflow: undefined,
      runRepository: undefined,
      openRun: undefined,
      openRunRepository: undefined,
    });
  });
});
