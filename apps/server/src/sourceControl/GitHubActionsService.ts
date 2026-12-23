import {
  GitHubActionsError,
  type GitHubActionsJobLog,
  type GitHubActionsReadRunInput,
  type GitHubActionsRun,
  type GitHubActionsJobsPage,
  type GitHubActionsListJobsInput,
  type GitHubActionsListRunsInput,
  type GitHubActionsReadJobLogInput,
  type GitHubActionsRunsPage,
  type ProjectId,
  type GitHubActionsArtifacts,
  type GitHubActionsControlRunInput,
  type GitHubActionsListArtifactsInput,
  type GitHubActionsListWorkflowsInput,
  type GitHubActionsReadWorkflowInput,
  type GitHubActionsWorkflowGraph,
  type GitHubActionsWorkflows,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import * as ProjectService from "../project/ProjectService.ts";
import * as RepositoryIdentityResolver from "../project/RepositoryIdentityResolver.ts";
import { SourceControlDrivers } from "./builtInDrivers.ts";
import { sourceControlDefinitions } from "./sourceControlDefinitions.ts";

export class GitHubActionsService extends Context.Service<
  GitHubActionsService,
  {
    readonly listRuns: (
      input: GitHubActionsListRunsInput,
    ) => Effect.Effect<GitHubActionsRunsPage, GitHubActionsError>;
    readonly readRun: (
      input: GitHubActionsReadRunInput,
    ) => Effect.Effect<GitHubActionsRun, GitHubActionsError>;
    readonly listJobs: (
      input: GitHubActionsListJobsInput,
    ) => Effect.Effect<GitHubActionsJobsPage, GitHubActionsError>;
    readonly readJobLog: (
      input: GitHubActionsReadJobLogInput,
    ) => Effect.Effect<GitHubActionsJobLog, GitHubActionsError>;
    readonly listWorkflows: (
      input: GitHubActionsListWorkflowsInput,
    ) => Effect.Effect<GitHubActionsWorkflows, GitHubActionsError>;
    readonly listArtifacts: (
      input: GitHubActionsListArtifactsInput,
    ) => Effect.Effect<GitHubActionsArtifacts, GitHubActionsError>;
    readonly readWorkflow: (
      input: GitHubActionsReadWorkflowInput,
    ) => Effect.Effect<GitHubActionsWorkflowGraph, GitHubActionsError>;
    readonly controlRun: (
      input: GitHubActionsControlRunInput,
    ) => Effect.Effect<void, GitHubActionsError>;
  }
>()("t3/sourceControl/GitHubActionsService") {}

const make = Effect.gen(function* () {
  const projects = yield* ProjectService.ProjectService;
  const identities = yield* RepositoryIdentityResolver.RepositoryIdentityResolver;
  const drivers = yield* SourceControlDrivers;

  const resolveRepository = Effect.fn("GitHubActionsService.resolveRepository")(function* (
    projectId: ProjectId,
    repositoryKey: string,
  ) {
    const project = yield* projects
      .getShell(projectId)
      .pipe(Effect.mapError((cause) => new GitHubActionsError({ reason: "request", cause })));
    if (Option.isNone(project)) return yield* new GitHubActionsError({ reason: "unsupported" });
    const identity =
      project.value.repositoryIdentity ??
      (yield* identities
        .resolve(project.value.workspaceRoot)
        .pipe(Effect.mapError((cause) => new GitHubActionsError({ reason: "request", cause }))));
    const repository = sourceControlDefinitions.repositorySelector(identity);
    if (
      identity?.provider !== "github" ||
      identity.canonicalKey !== repositoryKey ||
      repository === null
    ) {
      return yield* new GitHubActionsError({ reason: "unsupported" });
    }
    const api = (yield* drivers.get(identity.provider))?.githubActions;
    if (api === undefined) return yield* new GitHubActionsError({ reason: "unsupported" });
    return {
      api,
      host: sourceControlDefinitions.changeRequestHost(identity, identity.provider),
      repository,
    };
  });

  return GitHubActionsService.of({
    listRuns: Effect.fn("GitHubActionsService.listRuns")(function* ({
      projectId,
      repositoryKey,
      ...input
    }) {
      const { api, ...target } = yield* resolveRepository(projectId, repositoryKey);
      return yield* api.listRuns({ ...target, ...input });
    }),
    readRun: Effect.fn("GitHubActionsService.readRun")(function* ({
      projectId,
      repositoryKey,
      ...input
    }) {
      const { api, ...target } = yield* resolveRepository(projectId, repositoryKey);
      return yield* api.readRun({ ...target, ...input });
    }),
    listJobs: Effect.fn("GitHubActionsService.listJobs")(function* ({
      projectId,
      repositoryKey,
      ...input
    }) {
      const { api, ...target } = yield* resolveRepository(projectId, repositoryKey);
      return yield* api.listJobs({ ...target, ...input });
    }),
    readJobLog: Effect.fn("GitHubActionsService.readJobLog")(function* ({
      projectId,
      repositoryKey,
      ...input
    }) {
      const { api, ...target } = yield* resolveRepository(projectId, repositoryKey);
      return yield* api.readJobLog({ ...target, ...input });
    }),
    listWorkflows: Effect.fn("GitHubActionsService.listWorkflows")(function* ({
      projectId,
      repositoryKey,
      ...input
    }) {
      const { api, ...target } = yield* resolveRepository(projectId, repositoryKey);
      return yield* api.listWorkflows({ ...target, ...input });
    }),
    listArtifacts: Effect.fn("GitHubActionsService.listArtifacts")(function* ({
      projectId,
      repositoryKey,
      ...input
    }) {
      const { api, ...target } = yield* resolveRepository(projectId, repositoryKey);
      return yield* api.listArtifacts({ ...target, ...input });
    }),
    readWorkflow: Effect.fn("GitHubActionsService.readWorkflow")(function* ({
      projectId,
      repositoryKey,
      ...input
    }) {
      const { api, ...target } = yield* resolveRepository(projectId, repositoryKey);
      return yield* api.readWorkflow({ ...target, ...input });
    }),
    controlRun: Effect.fn("GitHubActionsService.controlRun")(function* ({
      projectId,
      repositoryKey,
      ...input
    }) {
      const { api, ...target } = yield* resolveRepository(projectId, repositoryKey);
      return yield* api.controlRun({ ...target, ...input });
    }),
  });
});

export const layer = Layer.effect(GitHubActionsService, make);
