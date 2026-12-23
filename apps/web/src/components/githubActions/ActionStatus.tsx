import { formatDuration, formatLiveDuration } from "@t3tools/shared/orchestrationTimingCopy";
import { msg, useMessages } from "gt-react";
import { CircleDashedIcon } from "lucide-react";

import { useNowSecond } from "~/hooks/useNowSecond";
import type { MessageResolver } from "~/i18n/messages";
import { cn } from "~/lib/utils";
import {
  pullRequestCheckStatusLabel,
  PullRequestCheckStatusIcon,
} from "../pullRequest/pullRequestPresentation";
import { type ActionStatus, elapsedMs } from "./githubActions.logic";

export function actionStatusLabel(status: ActionStatus, resolve: MessageResolver): string {
  return status === "queued"
    ? resolve(msg({ context: "GitHub Actions run or job status" })`Queued`)
    : pullRequestCheckStatusLabel({ status, url: null }, resolve);
}

/** Null is a job its run has not started. */
export function ActionStatusIcon({ status }: { status: ActionStatus | null }) {
  if (status !== null && status !== "queued") return <PullRequestCheckStatusIcon status={status} />;
  return (
    <CircleDashedIcon
      aria-hidden
      className={cn(
        "size-3.5 shrink-0",
        status === null ? "text-muted-foreground/50" : "text-warning",
      )}
    />
  );
}

function RunningDuration({ startedAt }: { startedAt: string }) {
  const resolve = useMessages();
  const elapsed = useNowSecond() - Date.parse(startedAt);
  return Number.isFinite(elapsed) ? formatLiveDuration(Math.max(0, elapsed), resolve) : null;
}

export function ActionDuration({
  startedAt,
  completedAt,
  running,
}: {
  startedAt: string | null;
  completedAt: string | null;
  running: boolean;
}) {
  const resolve = useMessages();
  if (startedAt === null) return null;
  if (running) return <RunningDuration startedAt={startedAt} />;
  const elapsed = elapsedMs(startedAt, completedAt);
  // GitHub's times are whole seconds.
  return elapsed === null
    ? null
    : elapsed < 1_000
      ? resolve(msg`${{ seconds: 0 }}s`)
      : formatDuration(elapsed, resolve);
}
