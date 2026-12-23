import type { GitHubActionsRunFilter } from "@t3tools/contracts";

const RUN_FILTERS: ReadonlyArray<string> = [
  "in_progress",
  "queued",
  "waiting",
  "success",
  "failure",
  "cancelled",
] satisfies ReadonlyArray<GitHubActionsRunFilter>;

// Key names no other page uses: the router merges every route's search into one type.
export interface ActionsSearch {
  readonly runQuery?: string | undefined;
  readonly runStatus?: GitHubActionsRunFilter | undefined;
  readonly runWorkflow?: string | undefined;
  /** A repository's canonical key; without one the page covers every repository. */
  readonly runRepository?: string | undefined;
  readonly openRun?: number | undefined;
  readonly openRunRepository?: string | undefined;
}

const text = (value: unknown) => {
  const string = typeof value === "number" ? String(value) : value;
  return typeof string === "string" && string.trim() ? string.slice(0, 200) : undefined;
};

export const actionsSearchFromUrl = (raw: Record<string, unknown>): ActionsSearch => ({
  runQuery: text(raw.runQuery),
  runStatus:
    typeof raw.runStatus === "string" && RUN_FILTERS.includes(raw.runStatus)
      ? (raw.runStatus as GitHubActionsRunFilter)
      : undefined,
  runWorkflow: text(raw.runWorkflow),
  runRepository: text(raw.runRepository),
  openRun:
    typeof raw.openRun === "number" && Number.isSafeInteger(raw.openRun) && raw.openRun > 0
      ? raw.openRun
      : undefined,
  openRunRepository: text(raw.openRunRepository),
});
