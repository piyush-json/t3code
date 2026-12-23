import type { GitHubActionsJob } from "@t3tools/contracts";
import { T, useMessages } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { useId } from "react";

import { cn } from "~/lib/utils";
import { ActionDuration, ActionStatusIcon, actionStatusLabel } from "./ActionStatus";
import { ActionsJobLog } from "./ActionsJobLog";
import { actionStatus, type ActionsRunRow, isActionActive } from "./githubActions.logic";

function JobSteps({ row, job }: { row: ActionsRunRow; job: GitHubActionsJob }) {
  const failedStep = job.steps.findLast((step) => actionStatus(step) === "failure");
  const active = isActionActive(job);
  // GitHub keeps one log per job, and serves it once the job is over.
  const log = active || job.conclusion === "skipped" ? null : <ActionsJobLog row={row} job={job} />;
  return (
    <div className="ml-1.75 border-l border-border/60 pb-2 pl-4">
      {job.steps.map((step) => (
        <div key={step.number}>
          <div className="flex min-h-7 items-center gap-2 text-xs">
            <ActionStatusIcon status={actionStatus(step)} />
            <span className="min-w-0 flex-1 truncate">{step.name}</span>
            <span className="shrink-0 font-mono text-2xs tabular-nums text-muted-foreground">
              {step.conclusion === "skipped" ? null : (
                <ActionDuration
                  startedAt={step.startedAt}
                  completedAt={step.completedAt}
                  running={step.status === "in_progress"}
                />
              )}
            </span>
          </div>
          {step === failedStep ? log : null}
        </div>
      ))}
      {failedStep === undefined ? log : null}
      {job.conclusion === "skipped" ? (
        <p className="py-1 text-xs text-muted-foreground">
          <T>GitHub skipped this job.</T>
        </p>
      ) : null}
      {active ? (
        <p className="py-1 text-xs text-muted-foreground">
          <T>GitHub shares the log when this job ends.</T>
        </p>
      ) : null}
    </div>
  );
}

export function ActionsJobItem({
  row,
  job,
  open,
  onToggle,
}: {
  row: ActionsRunRow;
  job: GitHubActionsJob;
  open: boolean;
  onToggle: () => void;
}) {
  const resolve = useMessages();
  const contentId = useId();
  const status = actionStatus(job);
  return (
    <section data-actions-job={job.id}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? contentId : undefined}
        onClick={onToggle}
        className="-mx-2 flex min-h-9 w-[calc(100%+1rem)] cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent/50 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <ChevronRightIcon
          aria-hidden
          className={cn("size-3.5 shrink-0 text-muted-foreground", open && "rotate-90")}
        />
        <ActionStatusIcon status={status} />
        <span className="min-w-0 flex-1 truncate">{job.name}</span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {actionStatusLabel(status, resolve)}
        </span>
        {status === "skipped" || status === "queued" ? null : (
          <span className="shrink-0 font-mono text-2xs tabular-nums text-muted-foreground">
            <ActionDuration
              startedAt={job.startedAt}
              completedAt={job.completedAt}
              running={isActionActive(job)}
            />
          </span>
        )}
      </button>
      {open ? (
        <div id={contentId}>
          <JobSteps row={row} job={job} />
        </div>
      ) : null}
    </section>
  );
}
