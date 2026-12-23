import { T, useGT, useMessages } from "gt-react";
import { CheckIcon, CopyIcon } from "lucide-react";

import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { githubActionsEnvironment, githubActionsErrorText } from "~/state/githubActions";
import { useEnvironmentQuery } from "~/state/query";
import type { GitHubActionsJob } from "@t3tools/contracts";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import {
  actionStatus,
  type ActionsRunRow,
  failurePrompt,
  type LogLine,
  type LogTone,
  parseLogLines,
} from "./githubActions.logic";

const TONE_CLASS: Record<LogTone, string> = {
  plain: "",
  error: "text-destructive",
  warning: "text-amber-600 dark:text-amber-400/90",
  heading: "font-medium text-foreground",
  command: "text-blue-600 dark:text-blue-400",
};

/** Opens a log at its last error, or at its end. */
function scrollToOutcome(node: HTMLElement | null) {
  if (node === null) return;
  const error = [...node.querySelectorAll<HTMLElement>("[data-log-error]")].at(-1);
  node.scrollTop = error ? error.offsetTop - node.clientHeight * 0.7 : node.scrollHeight;
}

function LogText({ lines }: { lines: ReadonlyArray<LogLine> }) {
  const gt = useGT();
  return (
    <pre
      ref={scrollToOutcome}
      tabIndex={0}
      aria-label={gt`Job log`}
      className="relative max-h-80 overflow-auto px-3 py-2 font-mono text-2xs leading-relaxed text-muted-foreground outline-none"
    >
      {lines.map((line, index) => (
        <span
          // oxlint-disable-next-line react/no-array-index-key -- a log's lines never move
          key={index}
          {...(line.tone === "error" ? { "data-log-error": "" } : {})}
          className={`block min-h-[1lh] ${TONE_CLASS[line.tone]}`}
        >
          {line.text}
        </span>
      ))}
    </pre>
  );
}

export function ActionsJobLog({ row, job }: { row: ActionsRunRow; job: GitHubActionsJob }) {
  const gt = useGT();
  const resolve = useMessages();
  const { environmentId, projectId, repositoryKey } = row.repository;
  const log = useEnvironmentQuery(
    githubActionsEnvironment.jobLog({
      environmentId,
      input: { projectId, repositoryKey, jobId: job.id },
    }),
  );
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  const openThread = useNewThreadHandler();
  const lines = log.data === null ? [] : parseLogLines(log.data.text);
  return (
    <div className="my-1 overflow-hidden rounded-lg border border-border/60 bg-muted/20">
      <div className="flex min-h-9 items-center gap-1.5 border-b border-border/60 py-1 pr-1.5 pl-3">
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {log.data === null || log.data.excerpt === "full" ? (
            <T>Job log</T>
          ) : log.data.excerpt === "tail" ? (
            <T>Job log, last lines</T>
          ) : (
            <T>Job log, cut off at the size limit</T>
          )}
        </span>
        {log.data === null ? null : (
          <>
            <Button
              size="xs"
              variant="outline"
              onClick={() => copyToClipboard(lines.map((line) => line.text).join("\n"))}
            >
              {isCopied ? <CheckIcon /> : <CopyIcon />}
              {isCopied ? <T>Copied</T> : <T>Copy</T>}
            </Button>
            {actionStatus(job) === "failure" ? (
              <Button
                size="xs"
                variant="outline"
                onClick={() =>
                  void openThread(
                    { environmentId, projectId },
                    { prompt: failurePrompt({ row, job, lines }) },
                  )
                }
              >
                <T>Send to agent</T>
              </Button>
            ) : null}
          </>
        )}
      </div>
      {log.data !== null ? (
        log.data.text === "" ? (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            <T>This job wrote no log.</T>
          </p>
        ) : (
          <LogText lines={lines} />
        )
      ) : log.error !== null ? (
        <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
          <p className="min-w-0 flex-1">
            {githubActionsErrorText(log.failure, log.error, resolve)}
          </p>
          <Button size="xs" variant="outline" disabled={log.isPending} onClick={log.refresh}>
            <T>Retry</T>
          </Button>
        </div>
      ) : (
        <p
          role="status"
          className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground"
          aria-label={gt`Loading job log`}
        >
          <Spinner size="sm" tone="muted" />
          <T>Loading job log…</T>
        </p>
      )}
    </div>
  );
}
