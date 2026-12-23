import * as Schema from "effect/Schema";

import { IsoDateTime, PositiveInt, ProjectId, TrimmedNonEmptyString } from "./baseSchemas.ts";

const GitHubActionsUrl = Schema.String.check(Schema.isPattern(/^https?:\/\/./i));

export const GITHUB_ACTIONS_LOG_MAX_CHARS = 200_000;

const GitHubActionsRunFilter = Schema.Literals([
  "queued",
  "in_progress",
  "waiting",
  "success",
  "failure",
  "cancelled",
]);
export type GitHubActionsRunFilter = typeof GitHubActionsRunFilter.Type;

export const GitHubActionsListRunsInput = Schema.Struct({
  projectId: ProjectId,
  repositoryKey: TrimmedNonEmptyString,
  branch: Schema.optionalKey(TrimmedNonEmptyString),
  status: Schema.optionalKey(GitHubActionsRunFilter),
  workflowId: Schema.optionalKey(PositiveInt),
  page: Schema.optionalKey(PositiveInt),
});
export type GitHubActionsListRunsInput = typeof GitHubActionsListRunsInput.Type;

export const GitHubActionsReadRunInput = Schema.Struct({
  projectId: ProjectId,
  repositoryKey: TrimmedNonEmptyString,
  runId: PositiveInt,
});
export type GitHubActionsReadRunInput = typeof GitHubActionsReadRunInput.Type;

export const GitHubActionsListJobsInput = Schema.Struct({
  projectId: ProjectId,
  repositoryKey: TrimmedNonEmptyString,
  runId: PositiveInt,
  attempt: PositiveInt,
  page: Schema.optionalKey(PositiveInt),
});
export type GitHubActionsListJobsInput = typeof GitHubActionsListJobsInput.Type;

export const GitHubActionsReadJobLogInput = Schema.Struct({
  projectId: ProjectId,
  repositoryKey: TrimmedNonEmptyString,
  jobId: PositiveInt,
});
export type GitHubActionsReadJobLogInput = typeof GitHubActionsReadJobLogInput.Type;

export const GitHubActionsJobLog = Schema.Struct({
  text: Schema.String.check(Schema.isMaxLength(GITHUB_ACTIONS_LOG_MAX_CHARS)),
  excerpt: Schema.Literals(["full", "tail", "download-limit"]),
});
export type GitHubActionsJobLog = typeof GitHubActionsJobLog.Type;

export const GitHubActionsRun = Schema.Struct({
  id: PositiveInt,
  number: PositiveInt,
  attempt: PositiveInt,
  name: Schema.String,
  branch: Schema.NullOr(Schema.String),
  commit: Schema.String,
  pullRequests: Schema.Array(PositiveInt),
  status: Schema.String,
  conclusion: Schema.NullOr(Schema.String),
  createdAt: IsoDateTime,
  startedAt: Schema.NullOr(IsoDateTime),
  updatedAt: IsoDateTime,
  title: Schema.String,
  event: Schema.String,
  actor: Schema.NullOr(
    Schema.Struct({ login: Schema.String, avatarUrl: Schema.NullOr(GitHubActionsUrl) }),
  ),
  workflowId: PositiveInt,
  /** The workflow file, such as `.github/workflows/ci.yml`; some GitHub-run workflows have none. */
  workflowPath: Schema.String,
  url: GitHubActionsUrl,
});
export type GitHubActionsRun = typeof GitHubActionsRun.Type;

const GitHubActionsStep = Schema.Struct({
  number: Schema.Int,
  name: Schema.String,
  status: Schema.String,
  conclusion: Schema.NullOr(Schema.String),
  startedAt: Schema.NullOr(IsoDateTime),
  completedAt: Schema.NullOr(IsoDateTime),
});
export type GitHubActionsStep = typeof GitHubActionsStep.Type;

const GitHubActionsJob = Schema.Struct({
  id: PositiveInt,
  name: Schema.String,
  status: Schema.String,
  conclusion: Schema.NullOr(Schema.String),
  startedAt: Schema.NullOr(IsoDateTime),
  completedAt: Schema.NullOr(IsoDateTime),
  steps: Schema.Array(GitHubActionsStep),
  url: Schema.NullOr(GitHubActionsUrl),
});
export type GitHubActionsJob = typeof GitHubActionsJob.Type;

export const GitHubActionsRunsPage = Schema.Struct({
  repository: TrimmedNonEmptyString,
  runs: Schema.Array(GitHubActionsRun),
  nextPage: Schema.NullOr(PositiveInt),
});
export type GitHubActionsRunsPage = typeof GitHubActionsRunsPage.Type;

export const GitHubActionsJobsPage = Schema.Struct({
  jobs: Schema.Array(GitHubActionsJob),
  nextPage: Schema.NullOr(PositiveInt),
});
export type GitHubActionsJobsPage = typeof GitHubActionsJobsPage.Type;

export const GitHubActionsListWorkflowsInput = Schema.Struct({
  projectId: ProjectId,
  repositoryKey: TrimmedNonEmptyString,
});
export type GitHubActionsListWorkflowsInput = typeof GitHubActionsListWorkflowsInput.Type;

export const GitHubActionsWorkflows = Schema.Struct({
  workflows: Schema.Array(Schema.Struct({ id: PositiveInt, name: Schema.String })),
});
export type GitHubActionsWorkflows = typeof GitHubActionsWorkflows.Type;

export const GitHubActionsListArtifactsInput = Schema.Struct({
  projectId: ProjectId,
  repositoryKey: TrimmedNonEmptyString,
  runId: PositiveInt,
});
export type GitHubActionsListArtifactsInput = typeof GitHubActionsListArtifactsInput.Type;

export const GitHubActionsArtifacts = Schema.Struct({
  artifacts: Schema.Array(
    Schema.Struct({
      id: PositiveInt,
      name: Schema.String,
      sizeBytes: Schema.Number,
      expired: Schema.Boolean,
    }),
  ),
});
export type GitHubActionsArtifacts = typeof GitHubActionsArtifacts.Type;

export const GitHubActionsReadWorkflowInput = Schema.Struct({
  projectId: ProjectId,
  repositoryKey: TrimmedNonEmptyString,
  path: TrimmedNonEmptyString,
  commit: TrimmedNonEmptyString,
});
export type GitHubActionsReadWorkflowInput = typeof GitHubActionsReadWorkflowInput.Type;

const GitHubActionsWorkflowJob = Schema.Struct({
  id: Schema.String,
  /** As written in the file, so it can hold `${{ }}` expressions. */
  name: Schema.NullOr(Schema.String),
  needs: Schema.Array(Schema.String),
});
export type GitHubActionsWorkflowJob = typeof GitHubActionsWorkflowJob.Type;

/** The jobs a workflow file declares. Null when the run has no readable file at its commit. */
export const GitHubActionsWorkflowGraph = Schema.Struct({
  jobs: Schema.NullOr(Schema.Array(GitHubActionsWorkflowJob)),
});
export type GitHubActionsWorkflowGraph = typeof GitHubActionsWorkflowGraph.Type;

export const GitHubActionsControlRunInput = Schema.Struct({
  projectId: ProjectId,
  repositoryKey: TrimmedNonEmptyString,
  runId: PositiveInt,
  action: Schema.Literals(["rerun", "rerun-failed", "cancel"]),
});
export type GitHubActionsControlRunInput = typeof GitHubActionsControlRunInput.Type;

export class GitHubActionsError extends Schema.TaggedError<GitHubActionsError>()(
  "GitHubActionsError",
  {
    reason: Schema.Literals([
      "unsupported",
      "sign-in",
      "access",
      "rate-limited",
      "request",
      "log-unavailable",
      "refused",
    ]),
    cause: Schema.optionalKey(Schema.Defect()),
  },
) {}
