import { useAtomValue } from "@effect/atom-react";
import {
  createAtomCommandScheduler,
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
} from "@t3tools/client-runtime/state/runtime";
import {
  GitHubActionsError,
  type GitHubActionsRunFilter,
  type GitHubActionsRunsPage,
  WS_METHODS,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { AsyncResult, Atom } from "effect/reactivity";
import { msg } from "gt-react";

import type {
  ActionsRepository,
  ActionsRunRow,
} from "../components/githubActions/githubActions.logic";
import { connectionAtomRuntime } from "../connection/runtime";
import type { MessageResolver } from "../i18n/messages";
import { appAtomRegistry } from "../rpc/atomRegistry";

const commandScheduler = createAtomCommandScheduler();

const listRuns = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:github-actions:runs",
  tag: WS_METHODS.githubActionsListRuns,
  staleTimeMs: 15_000,
});

const listWorkflows = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:github-actions:workflows",
  tag: WS_METHODS.githubActionsListWorkflows,
  staleTimeMs: 10 * 60_000,
});

export const githubActionsEnvironment = {
  run: createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
    label: "environment-data:github-actions:run",
    tag: WS_METHODS.githubActionsReadRun,
    staleTimeMs: 10_000,
  }),
  jobs: createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
    label: "environment-data:github-actions:jobs",
    tag: WS_METHODS.githubActionsListJobs,
    staleTimeMs: 10_000,
  }),
  // A commit's workflow file never changes.
  workflow: createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
    label: "environment-data:github-actions:workflow",
    tag: WS_METHODS.githubActionsReadWorkflow,
    staleTimeMs: 60 * 60_000,
  }),
  artifacts: createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
    label: "environment-data:github-actions:artifacts",
    tag: WS_METHODS.githubActionsListArtifacts,
    staleTimeMs: 30_000,
  }),
  jobLog: createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
    label: "environment-data:github-actions:job-log",
    tag: WS_METHODS.githubActionsReadJobLog,
    staleTimeMs: 60 * 60_000,
    idleTtlMs: 60_000,
  }),
  controlRun: createEnvironmentRpcCommand(connectionAtomRuntime, {
    label: "environment-data:github-actions:control-run",
    tag: WS_METHODS.githubActionsControlRun,
    scheduler: commandScheduler,
    concurrency: { mode: "serial", key: ({ environmentId }) => environmentId },
  }),
};

const READ_ERRORS = {
  unsupported: msg("GitHub Actions is unavailable for this project."),
  "sign-in": msg("Sign in to GitHub on this environment, then refresh."),
  access: msg(
    "GitHub could not provide access to these Actions results. Check repository access and Actions permissions.",
  ),
  "rate-limited": msg("GitHub's API rate limit was reached. Try again later."),
  request: msg("GitHub Actions could not be loaded. Try again."),
  "log-unavailable": msg(
    "GitHub returned no log for this job. It may have expired or be unavailable to this account.",
  ),
  refused: msg(
    "GitHub refused this. The run may have changed, be too old to run again, or need more access.",
  ),
} satisfies Record<GitHubActionsError["reason"], string>;

const isActionsError = Schema.is(GitHubActionsError);

export function githubActionsErrorText(
  failure: unknown,
  fallback: string | null,
  resolve: MessageResolver,
): string {
  return isActionsError(failure)
    ? resolve(READ_ERRORS[failure.reason])
    : (fallback ?? resolve(READ_ERRORS.request));
}

interface RunListTarget {
  readonly repositories: ReadonlyArray<ActionsRepository>;
  readonly status: GitHubActionsRunFilter | undefined;
  readonly workflow: string | undefined;
  readonly pages: number;
}

export interface ActionsRunList {
  readonly rows: ReadonlyArray<ActionsRunRow>;
  /** Every workflow name across the repositories, for the filter. */
  readonly workflows: ReadonlyArray<string>;
  readonly failures: ReadonlyArray<{
    readonly repository: ActionsRepository;
    readonly failure: unknown;
  }>;
  readonly answered: boolean;
  readonly isPending: boolean;
  readonly hasMore: boolean;
}

const repositoryInput = ({ projectId, repositoryKey }: ActionsRepository) => ({
  projectId,
  repositoryKey,
});

const workflowsAtom = (repository: ActionsRepository) =>
  listWorkflows({
    environmentId: repository.environmentId,
    input: repositoryInput(repository),
  });

const runsPageAtom = (
  repository: ActionsRepository,
  target: Pick<RunListTarget, "status">,
  workflowId: number | undefined,
  page: number,
) =>
  listRuns({
    environmentId: repository.environmentId,
    input: {
      ...repositoryInput(repository),
      ...(target.status === undefined ? {} : { status: target.status }),
      ...(workflowId === undefined ? {} : { workflowId }),
      ...(page === 1 ? {} : { page }),
    },
  });

const runListAtom = Atom.family((key: string) => {
  const target = JSON.parse(key) as RunListTarget;
  return Atom.make((get): ActionsRunList => {
    const rows = new Map<string, ActionsRunRow>();
    const workflows = new Set<string>();
    const failures: Array<ActionsRunList["failures"][number]> = [];
    let answered = target.repositories.length === 0;
    let isPending = false;
    let hasMore = false;
    for (const repository of target.repositories) {
      const workflowsResult = get(workflowsAtom(repository));
      const known = AsyncResult.getOrElse(workflowsResult, () => null)?.workflows;
      for (const { name } of known ?? []) workflows.add(name);
      let workflowIds: ReadonlyArray<number | undefined> = [undefined];
      if (target.workflow !== undefined) {
        if (known === undefined) {
          if (workflowsResult._tag === "Failure") {
            failures.push({
              repository,
              failure: Option.getOrNull(Cause.findErrorOption(workflowsResult.cause)),
            });
          } else isPending = true;
          continue;
        }
        workflowIds = known.flatMap(({ id, name }) => (name === target.workflow ? [id] : []));
        answered = true;
      }
      for (const workflowId of workflowIds) {
        for (let page = 1; page <= target.pages; page++) {
          const result = get(runsPageAtom(repository, target, workflowId, page));
          isPending ||= result.waiting;
          if (result._tag === "Failure") {
            failures.push({
              repository,
              failure: Option.getOrNull(Cause.findErrorOption(result.cause)),
            });
          }
          const answer: GitHubActionsRunsPage | null = AsyncResult.getOrElse(result, () => null);
          if (answer === null) break;
          answered = true;
          // A run started between two page reads moves the rest down, so one can appear twice.
          for (const run of answer.runs) {
            rows.set(`${repository.repositoryKey} ${run.id}`, {
              repository: { ...repository, name: answer.repository },
              run,
            });
          }
          if (answer.nextPage === null) break;
          if (page === target.pages) hasMore = true;
        }
      }
    }
    return {
      rows: [...rows.values()],
      workflows: [...workflows].toSorted((a, b) => a.localeCompare(b)),
      failures,
      answered,
      isPending,
      hasMore,
    };
  });
});

/** The runs of several repositories read side by side. Refreshing reads every loaded page again. */
export function useActionsRunList(target: RunListTarget) {
  const list = useAtomValue(runListAtom(JSON.stringify(target)));
  return {
    ...list,
    refresh: () => {
      for (const repository of target.repositories) {
        const workflows = workflowsAtom(repository);
        const workflowsResult = appAtomRegistry.get(workflows);
        if (workflowsResult._tag === "Failure") appAtomRegistry.refresh(workflows);
        const ids =
          target.workflow === undefined
            ? [undefined]
            : (AsyncResult.getOrElse(workflowsResult, () => null)?.workflows ?? []).flatMap(
                ({ id, name }) => (name === target.workflow ? [id] : []),
              );
        for (const id of ids) {
          for (let page = 1; page <= target.pages; page++) {
            const atom = runsPageAtom(repository, target, id, page);
            const answer = AsyncResult.getOrElse(appAtomRegistry.get(atom), () => null);
            appAtomRegistry.refresh(atom);
            if (answer === null || answer.nextPage === null) break;
          }
        }
      }
    },
  };
}
