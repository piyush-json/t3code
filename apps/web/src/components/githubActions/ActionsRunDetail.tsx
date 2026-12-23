import { formatBytes } from "@t3tools/shared/formatBytes";
import { T, useGT, useMessages, Var } from "gt-react";
import { ExternalLinkIcon, GitBranchIcon, PackageIcon, PackageOpenIcon } from "lucide-react";
import { useRef, useState } from "react";

import { useOpenLink } from "~/browser/useOpenLink";
import { useLiveRefresh } from "~/hooks/useLiveRefresh";
import { cn } from "~/lib/utils";
import { githubActionsEnvironment, githubActionsErrorText } from "~/state/githubActions";
import { useEnvironmentQuery } from "~/state/query";
import { textDirection } from "~/textDirection";
import { formatRelativeTimeLabel } from "~/timestampFormat";
import {
  PullRequestChecksStatusLine,
  PullRequestDetailTabBar,
  PullRequestDetailTitleRow,
} from "../pullRequest/PullRequestDetailLayout";
import { PullRequestActorLabel, PullRequestMetaLine } from "../pullRequest/pullRequestPresentation";
import { PullRequestsUnavailableState } from "../pullRequest/PullRequestsUnavailableState";
import { Button, InlineButton } from "../ui/button";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { RefreshIcon } from "../ui/refresh-icon";
import { Spinner } from "../ui/spinner";
import { ActionDuration, ActionStatusIcon } from "./ActionStatus";
import { ActionsJobItem } from "./ActionsJobItem";
import { ActionsRunControls } from "./ActionsRunControls";
import { WorkflowChip } from "./ActionsRunRow";
import {
  actionStatus,
  attentionFirst,
  type ActionsRunRow,
  combinedActionStatus,
  isActionActive,
  runTime,
} from "./githubActions.logic";
import { layoutWorkflowGraph } from "./workflowGraph.logic";
import { WorkflowGraphView } from "./WorkflowGraphView";

/** GitHub takes a moment to show what a re-run or cancel changed. */
const CONTROL_SETTLE_MS = 3_000;
const ACTIVE_REFRESH_MS = 12_000;

function ActionsArtifacts({ row }: { row: ActionsRunRow }) {
  const gt = useGT();
  const resolve = useMessages();
  const openLink = useOpenLink(null);
  const { environmentId, projectId, repositoryKey } = row.repository;
  const { data, error, failure, isPending, refresh } = useEnvironmentQuery(
    githubActionsEnvironment.artifacts({
      environmentId,
      input: { projectId, repositoryKey, runId: row.run.id },
    }),
  );
  if (data === null) {
    return error === null ? (
      <div className="m-auto">
        <Spinner tone="muted" size="md" />
      </div>
    ) : (
      <PullRequestsUnavailableState
        icon={<PackageIcon />}
        title={gt`Could not load artifacts`}
        error={githubActionsErrorText(failure, error, resolve)}
        refreshing={isPending}
        onRetry={refresh}
      />
    );
  }
  if (data.artifacts.length === 0) {
    return (
      <Empty size="compact">
        <EmptyMedia variant="icon">
          <PackageOpenIcon />
        </EmptyMedia>
        <EmptyHeader>
          <EmptyTitle>
            <T>This run has no artifacts</T>
          </EmptyTitle>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-12">
      {data.artifacts.map((artifact) => {
        const url = `${row.run.url}/artifacts/${artifact.id}`;
        const content = (
          <>
            <PackageIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-sm">{artifact.name}</span>
            <span className="shrink-0 font-mono text-2xs tabular-nums text-muted-foreground">
              {artifact.expired ? gt`Expired` : formatBytes(artifact.sizeBytes)}
            </span>
          </>
        );
        const className = "flex w-full items-center gap-3 rounded-md px-2 py-2.5";
        return (
          <div key={artifact.id} className="border-b border-border/60 py-0.5 last:border-b-0">
            {artifact.expired ? (
              <div className={cn(className, "opacity-60")}>{content}</div>
            ) : (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(className, "hover:bg-accent/50")}
                onClick={(event) => {
                  event.preventDefault();
                  void openLink(url, { event }).catch(console.error);
                }}
              >
                {content}
                <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              </a>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Keyed by run, so what is open belongs to one run. */
export function ActionsRunDetail({
  row: listed,
  onControlled,
}: {
  row: ActionsRunRow;
  onControlled: () => void;
}) {
  const gt = useGT();
  const resolve = useMessages();
  const openLink = useOpenLink(null);
  const [tab, setTab] = useState<"jobs" | "artifacts">("jobs");
  const [toggled, setToggled] = useState<ReadonlyMap<number, boolean>>(new Map());
  const jobsRef = useRef<HTMLDivElement>(null);
  const { environmentId, projectId, repositoryKey } = listed.repository;
  const target = { projectId, repositoryKey };
  const runQuery = useEnvironmentQuery(
    githubActionsEnvironment.run({ environmentId, input: { ...target, runId: listed.run.id } }),
  );
  const read = runQuery.data;
  // Whichever was read last: the list refreshes on its own too.
  const run =
    read !== null &&
    (read.attempt > listed.run.attempt ||
      (read.attempt === listed.run.attempt && read.updatedAt >= listed.run.updatedAt))
      ? read
      : listed.run;
  const row: ActionsRunRow = { repository: listed.repository, run };
  const active = isActionActive(run);
  const jobsQuery = useEnvironmentQuery(
    githubActionsEnvironment.jobs({
      environmentId,
      input: { ...target, runId: run.id, attempt: run.attempt },
    }),
  );
  const workflowQuery = useEnvironmentQuery(
    run.workflowPath
      ? githubActionsEnvironment.workflow({
          environmentId,
          input: { ...target, path: run.workflowPath, commit: run.commit },
        })
      : null,
  );
  const jobs = attentionFirst(jobsQuery.data?.jobs ?? []);
  const graph =
    jobsQuery.data === null ? null : layoutWorkflowGraph(workflowQuery.data?.jobs ?? null, jobs);
  const firstFailure = jobs.find((job) => actionStatus(job) === "failure")?.id;
  const isOpen = (jobId: number) => toggled.get(jobId) ?? jobId === firstFailure;
  const setOpen = (jobId: number, open: boolean) =>
    setToggled((current) => new Map(current).set(jobId, open));

  const refresh = () => {
    runQuery.refresh();
    jobsQuery.refresh();
  };
  useLiveRefresh(
    () => {
      if (runQuery.isPending || jobsQuery.isPending) return false;
      refresh();
    },
    {
      key: `github-actions-run:${repositoryKey}:${run.id}`,
      enabled: active || jobs.some(isActionActive),
      intervalMs: ACTIVE_REFRESH_MS,
    },
  );

  // A skipped job was never meant to pass.
  const counted = jobs.filter((job) => actionStatus(job) !== "skipped");
  const passing = counted.filter((job) => actionStatus(job) === "success").length;
  const status = actionStatus(run);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-4 pb-3">
        <PullRequestDetailTitleRow className="h-7 gap-1 text-sm sm:text-xs">
          <span className="min-w-0 truncate font-medium text-muted-foreground">
            {row.repository.name}
          </span>
          <InlineButton
            className="shrink-0 font-medium"
            aria-label={gt`Open run ${{ number: run.number }} on GitHub`}
            render={<a href={run.url} target="_blank" rel="noopener noreferrer" />}
            onClick={(event) => {
              event.preventDefault();
              void openLink(run.url, { event }).catch(console.error);
            }}
          >
            #{run.number}
            <ExternalLinkIcon aria-hidden className="size-2.5" />
          </InlineButton>
          <span className="flex-1" />
          <ActionsRunControls
            row={row}
            onControlled={() => {
              refresh();
              onControlled();
              setTimeout(() => {
                refresh();
                onControlled();
              }, CONTROL_SETTLE_MS);
            }}
          />
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={gt`Refresh run`}
            disabled={runQuery.isPending || jobsQuery.isPending}
            onClick={refresh}
          >
            <RefreshIcon size="sm" refreshing={runQuery.isPending || jobsQuery.isPending} />
          </Button>
        </PullRequestDetailTitleRow>
        <PullRequestDetailTitleRow className="mt-1 gap-2">
          <h2
            className="min-w-0 flex-1 text-base font-semibold leading-snug wrap-anywhere"
            dir={textDirection(run.title)}
          >
            {run.title || run.name}
          </h2>
        </PullRequestDetailTitleRow>
        <div className="mt-2 flex min-h-5 min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <PullRequestMetaLine className="min-w-0 flex-1 whitespace-nowrap">
            {run.actor ? <PullRequestActorLabel actor={{ ...run.actor, name: null }} /> : null}
            <span>{formatRelativeTimeLabel(runTime(run), undefined, resolve)}</span>
            <span>
              {active ? (
                <T>
                  running for{" "}
                  <Var>
                    <ActionDuration startedAt={runTime(run)} completedAt={null} running />
                  </Var>
                </T>
              ) : (
                <T>
                  took{" "}
                  <Var>
                    <ActionDuration
                      startedAt={runTime(run)}
                      completedAt={run.updatedAt}
                      running={false}
                    />
                  </Var>
                </T>
              )}
            </span>
            {run.attempt > 1 ? <span>{gt`attempt ${{ number: run.attempt }}`}</span> : null}
          </PullRequestMetaLine>
          {run.name ? <WorkflowChip name={run.name} className="shrink-0" /> : null}
        </div>
        <div className="mt-2 flex min-h-5 min-w-0 items-center gap-2 text-xs text-muted-foreground">
          {run.branch ? (
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              <GitBranchIcon aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate font-mono">{run.branch}</span>
            </span>
          ) : (
            <span className="flex-1" />
          )}
          <span className="shrink-0 font-mono">{run.commit.slice(0, 7)}</span>
        </div>
      </div>
      <PullRequestDetailTabBar
        label={gt`Run tabs`}
        tabs={[
          { value: "jobs", label: gt({ context: "GitHub Actions run tab" })`Jobs` },
          { value: "artifacts", label: gt({ context: "GitHub Actions run tab" })`Artifacts` },
        ]}
        value={tab}
        onValueChange={setTab}
      >
        {counted.length > 0 ? (
          <PullRequestChecksStatusLine
            icon={<ActionStatusIcon status={combinedActionStatus(jobs) ?? status} />}
            label={gt`${{ passing }} of ${{ total: counted.length }} passing`}
          />
        ) : null}
      </PullRequestDetailTabBar>
      {tab === "artifacts" ? (
        <ActionsArtifacts row={row} />
      ) : jobsQuery.data === null ? (
        jobsQuery.error === null ? (
          <div className="m-auto">
            <Spinner tone="muted" size="md" />
          </div>
        ) : (
          <PullRequestsUnavailableState
            title={gt`Could not load jobs`}
            error={githubActionsErrorText(jobsQuery.failure, jobsQuery.error, resolve)}
            refreshing={jobsQuery.isPending}
            onRetry={jobsQuery.refresh}
          />
        )
      ) : (
        <div
          ref={jobsRef}
          className="min-h-0 flex-1 overflow-y-auto border-t border-border/60 px-4 pt-3 pb-12"
        >
          {graph ? (
            <div className="mb-3">
              <WorkflowGraphView
                graph={graph}
                onOpenJob={(jobId) => {
                  setOpen(jobId, true);
                  jobsRef.current
                    ?.querySelector(`[data-actions-job="${jobId}"]`)
                    ?.scrollIntoView({ block: "start", behavior: "smooth" });
                }}
              />
            </div>
          ) : null}
          {jobs.length === 0 ? (
            <p className="py-2 text-sm text-muted-foreground">
              {active ? <T>No job has started yet.</T> : <T>This run started no jobs.</T>}
            </p>
          ) : null}
          {jobs.map((job) => (
            <ActionsJobItem
              key={job.id}
              row={row}
              job={job}
              open={isOpen(job.id)}
              onToggle={() => setOpen(job.id, !isOpen(job.id))}
            />
          ))}
          {jobsQuery.data.nextPage === null ? null : (
            <p className="py-2 text-xs text-muted-foreground">
              <T>Showing the first 100 jobs. Open the run on GitHub for the rest.</T>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
