import {
  GITHUB_ACTIONS_LOG_MAX_CHARS,
  GitHubActionsError,
  IsoDateTime,
  PositiveInt,
} from "@t3tools/contracts";
import type { SourceControlDriverInstance } from "@t3tools/source-control-core/server/driver";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as NodeUtil from "node:util";

import { workflowFileJobs } from "./githubActionsWorkflowFile.ts";
import type { GitHubApiError } from "./GitHubRequestPolicy.ts";
import * as GitHubRest from "./GitHubRest.ts";

const JOB_LOG_MAX_DOWNLOAD_BYTES = 16 * 1024 * 1024;
const LOG_PARTIAL_LINE_MAX_CHARS = 4_000;
const WORKFLOW_FILE_MAX_BYTES = 1024 * 1024;
const Url = Schema.String.check(Schema.isPattern(/^https?:\/\/./i));
const isUrl = Schema.is(Url);
const Actor = Schema.Struct({
  login: Schema.String,
  avatar_url: Schema.optionalKey(Schema.NullOr(Schema.String)),
});
const Run = Schema.Struct({
  id: PositiveInt,
  run_number: PositiveInt,
  run_attempt: Schema.optionalKey(PositiveInt),
  name: Schema.NullOr(Schema.String),
  head_branch: Schema.NullOr(Schema.String),
  head_sha: Schema.String,
  pull_requests: Schema.optionalKey(
    Schema.NullOr(Schema.Array(Schema.Struct({ number: PositiveInt }))),
  ),
  status: Schema.String,
  conclusion: Schema.NullOr(Schema.String),
  created_at: IsoDateTime,
  run_started_at: Schema.optionalKey(Schema.NullOr(IsoDateTime)),
  updated_at: IsoDateTime,
  display_title: Schema.optionalKey(Schema.NullOr(Schema.String)),
  event: Schema.String,
  triggering_actor: Schema.optionalKey(Schema.NullOr(Actor)),
  actor: Schema.optionalKey(Schema.NullOr(Actor)),
  workflow_id: PositiveInt,
  path: Schema.optionalKey(Schema.NullOr(Schema.String)),
  html_url: Url,
});
const decodeRun = Schema.decodeUnknownEffect(Schema.fromJsonString(Run));
const decodeRuns = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Struct({
      workflow_runs: Schema.Array(Run),
    }),
  ),
);

const decodeJobs = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Struct({
      jobs: Schema.Array(
        Schema.Struct({
          id: PositiveInt,
          name: Schema.String,
          status: Schema.String,
          conclusion: Schema.NullOr(Schema.String),
          started_at: Schema.NullOr(IsoDateTime),
          completed_at: Schema.NullOr(IsoDateTime),
          html_url: Schema.NullOr(Url),
          steps: Schema.optionalKey(
            Schema.NullOr(
              Schema.Array(
                Schema.Struct({
                  number: Schema.Int,
                  name: Schema.String,
                  status: Schema.String,
                  conclusion: Schema.NullOr(Schema.String),
                  started_at: Schema.optionalKey(Schema.NullOr(IsoDateTime)),
                  completed_at: Schema.optionalKey(Schema.NullOr(IsoDateTime)),
                }),
              ),
            ),
          ),
        }),
      ),
    }),
  ),
);

const runOf = (run: typeof Run.Type) => ({
  id: run.id,
  number: run.run_number,
  attempt: run.run_attempt ?? 1,
  name: run.name ?? "",
  branch: run.head_branch,
  commit: run.head_sha,
  pullRequests: run.pull_requests?.map((pr) => pr.number) ?? [],
  status: run.status,
  conclusion: run.conclusion,
  createdAt: run.created_at,
  startedAt: run.run_started_at ?? null,
  updatedAt: run.updated_at,
  title: run.display_title ?? "",
  event: run.event,
  actor: actorOf(run.triggering_actor ?? run.actor),
  workflowId: run.workflow_id,
  workflowPath: run.path ?? "",
  url: run.html_url,
});

const decodeWorkflows = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Struct({
      workflows: Schema.Array(Schema.Struct({ id: PositiveInt, name: Schema.String })),
    }),
  ),
);

const decodeArtifacts = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Struct({
      artifacts: Schema.Array(
        Schema.Struct({
          id: PositiveInt,
          name: Schema.String,
          size_in_bytes: Schema.Number,
          expired: Schema.Boolean,
        }),
      ),
    }),
  ),
);

const CONTROL_ENDPOINTS = {
  rerun: "rerun",
  "rerun-failed": "rerun-failed-jobs",
  cancel: "cancel",
} as const;

const undecodable = (cause: unknown) => new GitHubActionsError({ reason: "request", cause });

/** GitHub starts every line with a timestamp the log view has no use for. */
function readableLog(body: string, truncated: boolean) {
  const text = NodeUtil.stripVTControlCharacters(body)
    .replace(/\r\n?/g, "\n")
    .replace(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z ?/gmu, "")
    .replace(/\n$/u, "");
  if (text.length <= GITHUB_ACTIONS_LOG_MAX_CHARS) {
    return { text, excerpt: truncated ? ("download-limit" as const) : ("full" as const) };
  }
  const tail = text.slice(-GITHUB_ACTIONS_LOG_MAX_CHARS);
  const firstBreak = tail.indexOf("\n");
  // Drop a line cut short, unless it is so long that most of the excerpt would go with it.
  const start = firstBreak < LOG_PARTIAL_LINE_MAX_CHARS ? firstBreak + 1 : 0;
  return {
    text: tail.slice(start).replace(/^[\uDC00-\uDFFF]/, ""),
    excerpt: truncated ? ("download-limit" as const) : ("tail" as const),
  };
}

function actorOf(actor: typeof Actor.Type | null | undefined) {
  if (!actor) return null;
  const avatarUrl = actor.avatar_url ?? null;
  return { login: actor.login, avatarUrl: avatarUrl && isUrl(avatarUrl) ? avatarUrl : null };
}

function readError(error: GitHubApiError): GitHubActionsError {
  switch (error._tag) {
    case "GitHubCliMissingError":
    case "GitHubNotSignedInError":
    case "GitHubApiAuthenticationError":
      return new GitHubActionsError({ reason: "sign-in", cause: error });
    case "GitHubApiNotFoundError":
    case "GitHubHostDisabledError":
      return new GitHubActionsError({ reason: "access", cause: error });
    case "GitHubApiResponseError":
      return new GitHubActionsError({
        reason: error.status === 403 ? "access" : "request",
        cause: error,
      });
    case "GitHubApiRateLimitError":
    case "SourceControlRateLimitPausedError":
      return new GitHubActionsError({ reason: "rate-limited", cause: error });
    default:
      return new GitHubActionsError({ reason: "request", cause: error });
  }
}

export const make = Effect.gen(function* () {
  const api = yield* GitHubRest.GitHubRest;

  const repositoryPath = Effect.fn("GitHubActions.repositoryPath")(function* (repository: string) {
    const parts = repository.split("/");
    if (parts.length !== 2 || parts.some((part) => !part || part === "." || part === "..")) {
      return yield* new GitHubActionsError({ reason: "unsupported" });
    }
    return `repos/${parts.map(encodeURIComponent).join("/")}`;
  });
  const actionsPath = (repository: string, endpoint: string) =>
    Effect.map(repositoryPath(repository), (root) => `${root}/actions/${endpoint}`);

  const readPage = Effect.fn("GitHubActions.readPage")(function* (input: {
    readonly host: string;
    readonly repository: string;
    readonly endpoint: string;
    readonly page?: number;
    readonly perPage?: number;
    readonly branch?: string;
    readonly status?: string;
  }) {
    const path = yield* actionsPath(input.repository, input.endpoint);
    const page = input.page ?? 1;
    const query = new URLSearchParams({
      per_page: String(input.perPage ?? 25),
      page: String(page),
    });
    if (input.branch !== undefined) query.set("branch", input.branch);
    if (input.status !== undefined) query.set("status", input.status);
    const response = yield* api
      .rest({
        host: input.host,
        operation: "readGitHubActionsPage",
        path: `${path}?${query}`,
        allowReserve: false,
      })
      .pipe(Effect.mapError(readError));
    if (response.truncated) return yield* new GitHubActionsError({ reason: "request" });
    return {
      body: response.body,
      nextPage: /;\s*rel="next"/u.test(response.headers.link ?? "") ? page + 1 : null,
    };
  });

  return {
    listRuns: Effect.fn("GitHubActions.listRuns")(function* (input) {
      const page = yield* readPage({
        ...input,
        endpoint: input.workflowId === undefined ? "runs" : `workflows/${input.workflowId}/runs`,
      });
      const response = yield* decodeRuns(page.body).pipe(Effect.mapError(undecodable));
      return {
        repository: input.repository,
        nextPage: page.nextPage,
        runs: response.workflow_runs.map(runOf),
      };
    }),
    readRun: Effect.fn("GitHubActions.readRun")(function* (input) {
      const page = yield* readPage({ ...input, endpoint: `runs/${input.runId}` });
      return runOf(yield* decodeRun(page.body).pipe(Effect.mapError(undecodable)));
    }),
    listJobs: Effect.fn("GitHubActions.listJobs")(function* (input) {
      const page = yield* readPage({
        ...input,
        perPage: 100,
        endpoint: `runs/${input.runId}/attempts/${input.attempt}/jobs`,
      });
      const response = yield* decodeJobs(page.body).pipe(Effect.mapError(undecodable));
      return {
        nextPage: page.nextPage,
        jobs: response.jobs.map((job) => ({
          id: job.id,
          name: job.name,
          status: job.status,
          conclusion: job.conclusion,
          startedAt: job.started_at,
          completedAt: job.completed_at,
          steps: (job.steps ?? []).map((step) => ({
            number: step.number,
            name: step.name,
            status: step.status,
            conclusion: step.conclusion,
            startedAt: step.started_at ?? null,
            completedAt: step.completed_at ?? null,
          })),
          url: job.html_url,
        })),
      };
    }),
    readJobLog: Effect.fn("GitHubActions.readJobLog")(function* ({ host, repository, jobId }) {
      const path = yield* actionsPath(repository, `jobs/${jobId}/logs`);
      const response = yield* api
        .rest({
          host,
          path,
          operation: "readGitHubActionsJobLog",
          maxResponseBytes: JOB_LOG_MAX_DOWNLOAD_BYTES,
          stopOnTruncation: true,
          timeout: "60 seconds",
          allowReserve: false,
        })
        .pipe(
          Effect.mapError((error) =>
            error._tag === "GitHubApiNotFoundError" ||
            (error._tag === "GitHubApiResponseError" && error.status === 410)
              ? new GitHubActionsError({ reason: "log-unavailable", cause: error })
              : readError(error),
          ),
        );
      return readableLog(response.body, response.truncated);
    }),
    listWorkflows: Effect.fn("GitHubActions.listWorkflows")(function* (input) {
      const page = yield* readPage({ ...input, endpoint: "workflows", perPage: 100 });
      return yield* decodeWorkflows(page.body).pipe(Effect.mapError(undecodable));
    }),
    listArtifacts: Effect.fn("GitHubActions.listArtifacts")(function* (input) {
      const page = yield* readPage({
        ...input,
        endpoint: `runs/${input.runId}/artifacts`,
        perPage: 100,
      });
      const response = yield* decodeArtifacts(page.body).pipe(Effect.mapError(undecodable));
      return {
        artifacts: response.artifacts.map((artifact) => ({
          id: artifact.id,
          name: artifact.name,
          sizeBytes: artifact.size_in_bytes,
          expired: artifact.expired,
        })),
      };
    }),
    readWorkflow: Effect.fn("GitHubActions.readWorkflow")(function* (input) {
      // A required workflow's path names the repository and ref it came from after an "@".
      if (!/^\.github\/workflows\/[^/@]+\.ya?ml$/u.test(input.path)) return { jobs: null };
      const root = yield* repositoryPath(input.repository);
      const file = input.path.split("/").map(encodeURIComponent).join("/");
      const response = yield* api
        .rest({
          host: input.host,
          operation: "readGitHubActionsWorkflowFile",
          path: `${root}/contents/${file}?${new URLSearchParams({ ref: input.commit })}`,
          accept: "application/vnd.github.raw+json",
          maxResponseBytes: WORKFLOW_FILE_MAX_BYTES,
          allowReserve: false,
        })
        .pipe(
          // The run outlives its file when the branch is force-pushed or the fork is deleted.
          Effect.catchTags({ GitHubApiNotFoundError: () => Effect.succeed(null) }),
          Effect.mapError(readError),
        );
      if (response === null || response.truncated) return { jobs: null };
      return { jobs: workflowFileJobs(response.body) };
    }),
    controlRun: Effect.fn("GitHubActions.controlRun")(function* (input) {
      const path = yield* actionsPath(
        input.repository,
        `runs/${input.runId}/${CONTROL_ENDPOINTS[input.action]}`,
      );
      yield* api
        .rest({
          host: input.host,
          operation: "controlGitHubActionsRun",
          method: "POST",
          path,
          discardSuccessBody: true,
        })
        .pipe(
          Effect.mapError((error) =>
            // Also 403 when the run is too old to run again, or is already running.
            error._tag === "GitHubApiResponseError" && [403, 409, 422].includes(error.status)
              ? new GitHubActionsError({ reason: "refused", cause: error })
              : readError(error),
          ),
        );
    }),
  } satisfies NonNullable<SourceControlDriverInstance["githubActions"]>;
});
