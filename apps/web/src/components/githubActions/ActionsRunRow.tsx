import { useMessages } from "gt-react";
import { memo } from "react";

import { cn } from "~/lib/utils";
import {
  PULL_REQUEST_PAGE_ROW_CLASS,
  PULL_REQUEST_ROW_CLASS,
  PULL_REQUEST_ROW_NUMBER_CLASS,
  PullRequestRowAuthor,
  PullRequestRowLines,
} from "../pullRequest/PullRequestListRow";
import { PullRequestLabelChip } from "../pullRequest/pullRequestPresentation";
import { MiddleTruncate } from "../ui/middle-truncate";
import { ActionDuration, ActionStatusIcon, actionStatusLabel } from "./ActionStatus";
import {
  actionStatus,
  type ActionsRunRow as ActionsRunRowData,
  isActionActive,
  runTime,
} from "./githubActions.logic";

const WORKFLOW_CHIP_COLOR = "4493f8";

export function WorkflowChip({ name, className }: { name: string; className?: string }) {
  return (
    <PullRequestLabelChip
      label={{ name, color: WORKFLOW_CHIP_COLOR, description: null }}
      {...(className ? { className } : {})}
    />
  );
}

export const ActionsRunRow = memo(function ActionsRunRow({
  row,
  selected,
  showRepository,
  onSelect,
}: {
  row: ActionsRunRowData;
  selected: boolean;
  showRepository: boolean;
  onSelect: (row: ActionsRunRowData) => void;
}) {
  const resolve = useMessages();
  const { run, repository } = row;
  const status = actionStatus(run);
  return (
    <div
      className={cn(
        "flex items-center rounded-md [content-visibility:auto] [contain-intrinsic-block-size:56.5px]",
        selected
          ? "bg-accent forced-colors:outline-2 forced-colors:outline-solid forced-colors:-outline-offset-2"
          : "hover:bg-accent/60",
      )}
    >
      <button
        type="button"
        aria-current={selected ? "true" : undefined}
        onClick={() => onSelect(row)}
        className={cn(PULL_REQUEST_ROW_CLASS, PULL_REQUEST_PAGE_ROW_CLASS)}
      >
        <span className="mt-0.75 flex w-4 shrink-0 justify-center self-start">
          <ActionStatusIcon status={status} />
        </span>
        <PullRequestRowLines
          layout="page"
          title={run.title || run.name}
          number={<span className={PULL_REQUEST_ROW_NUMBER_CLASS}>#{run.number}</span>}
          status={
            <span className="font-mono tabular-nums text-muted-foreground">
              <ActionDuration
                startedAt={runTime(run)}
                completedAt={run.updatedAt}
                running={isActionActive(run)}
              />
            </span>
          }
          metaClassName="@container/run-meta"
          meta={
            <>
              {run.actor ? (
                <PullRequestRowAuthor
                  actor={{ ...run.actor, name: null }}
                  className="min-w-3.5 max-w-40"
                  labelClassName="sr-only @xs/run-meta:not-sr-only @xs/run-meta:truncate"
                />
              ) : null}
              {showRepository ? <span className="truncate">{repository.name}</span> : null}
              {run.name ? <WorkflowChip name={run.name} className="max-w-36 shrink-0" /> : null}
              {run.branch ? (
                <span className="hidden min-w-0 font-mono @sm/run-meta:flex">
                  <MiddleTruncate value={run.branch} variant="cap-aligned" />
                </span>
              ) : null}
            </>
          }
          metaStatus={<span className="truncate">{actionStatusLabel(status, resolve)}</span>}
          updatedAt={runTime(run)}
        />
      </button>
    </div>
  );
});
