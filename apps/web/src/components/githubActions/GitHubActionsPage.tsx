import type { GitHubActionsRunFilter } from "@t3tools/contracts";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { msg, type Msg, T, useGT, useMessages } from "gt-react";
import {
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  CirclePlayIcon,
  CircleXIcon,
  ClockIcon,
  FolderGit2Icon,
  LayersIcon,
  ListFilterIcon,
  LoaderCircleIcon,
  OctagonXIcon,
  WorkflowIcon,
  XIcon,
} from "lucide-react";
import { Fragment, useState } from "react";

import { isElectron } from "~/env";
import { useDebouncedValue } from "~/state/queries";
import { useLiveRefresh } from "~/hooks/useLiveRefresh";
import { useNowMinute } from "~/hooks/useNowMinute";
import type { Unresolved } from "~/i18n/messages";
import { cn } from "~/lib/utils";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { useProjects } from "~/state/entities";
import { useEnvironments, useGitHubActionsSupported } from "~/state/environments";
import {
  githubActionsEnvironment,
  githubActionsErrorText,
  useActionsRunList,
} from "~/state/githubActions";
import { useEnvironmentQuery } from "~/state/query";
import { PreviewPanelShell } from "../preview/PreviewPanelShell";
import { PullRequestCompactFilterMenu } from "../pullRequest/PullRequestCompactFilterMenu";
import { PullRequestListGhost } from "../pullRequest/PullRequestGhosts";
import {
  PullRequestSearchInput,
  type PullRequestFilterOption,
} from "../pullRequest/PullRequestListFilters";
import { resolveFilterOptions } from "../pullRequest/pullRequestListOptions";
import { PullRequestsUnavailableState } from "../pullRequest/PullRequestsUnavailableState";
import { Button } from "../ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { RefreshIcon } from "../ui/refresh-icon";
import { Separator } from "../ui/separator";
import { SidebarInset } from "../ui/sidebar";
import { Spinner } from "../ui/spinner";
import { WorkspaceBreadcrumb, WorkspaceBreadcrumbItem } from "../WorkspaceBreadcrumb";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import type { ActionsSearch } from "./actionsSearch.logic";
import { ActionsRunDetail } from "./ActionsRunDetail";
import { ActionsRunRow } from "./ActionsRunRow";
import {
  type ActionsRepository,
  type ActionsRunRow as ActionsRunRowData,
  groupRuns,
  isActionActive,
  matchesRunQuery,
  type RunGroupKey,
} from "./githubActions.logic";

const STATUS_OPTIONS = [
  { value: "all", label: msg("All statuses"), Icon: LayersIcon },
  {
    value: "in_progress",
    label: msg({ context: "GitHub Actions run status" })`Running`,
    Icon: LoaderCircleIcon,
  },
  {
    value: "queued",
    label: msg({ context: "GitHub Actions run or job status" })`Queued`,
    Icon: CircleDashedIcon,
  },
  { value: "waiting", label: msg("Awaiting action"), Icon: CircleDotIcon },
  {
    value: "success",
    label: msg({ context: "GitHub Actions run status" })`Passed`,
    Icon: CircleCheckIcon,
  },
  {
    value: "failure",
    label: msg({ context: "GitHub Actions run status" })`Failed`,
    Icon: CircleXIcon,
  },
  {
    value: "cancelled",
    label: msg({ context: "GitHub Actions run status" })`Cancelled`,
    Icon: OctagonXIcon,
  },
] as const satisfies ReadonlyArray<
  Unresolved<PullRequestFilterOption<GitHubActionsRunFilter | "all">>
>;

const GROUP_LABELS = {
  running: msg({ context: "group of GitHub Actions runs" })`Running`,
  today: msg("Today"),
  yesterday: msg("Yesterday"),
  earlier: msg({ context: "group of GitHub Actions runs older than yesterday" })`Earlier`,
} as const satisfies Record<RunGroupKey, string | Msg>;

const ACTIVE_REFRESH_MS = 20_000;
const IDLE_REFRESH_MS = 60_000;

const rowKey = ({ repository, run }: ActionsRunRowData) => `${repository.repositoryKey} ${run.id}`;

/** One entry per GitHub repository, however many projects and machines have it checked out. */
function useActionsRepositories(): ReadonlyArray<ActionsRepository> {
  const { environments } = useEnvironments();
  const projects = useProjects();
  const capable = new Set(
    environments
      .filter((item) => item.serverConfig?.environment.capabilities.githubActions === true)
      .map((item) => item.environmentId),
  );
  const repositories = new Map<string, ActionsRepository>();
  for (const project of projects) {
    const identity = project.repositoryIdentity;
    if (identity?.provider !== "github" || !capable.has(project.environmentId)) continue;
    if (repositories.has(identity.canonicalKey)) continue;
    repositories.set(identity.canonicalKey, {
      environmentId: project.environmentId,
      projectId: project.id,
      repositoryKey: identity.canonicalKey,
      name:
        identity.owner && identity.name
          ? `${identity.owner}/${identity.name}`
          : (identity.displayName ?? identity.canonicalKey),
    });
  }
  return [...repositories.values()].toSorted((a, b) => a.name.localeCompare(b.name));
}

function GroupHeader({ group, count }: { group: RunGroupKey; count: number }) {
  const resolve = useMessages();
  return (
    <div className="flex items-center gap-2 px-3 pb-1 text-xs font-medium text-muted-foreground/70">
      {group === "running" ? (
        <LoaderCircleIcon aria-hidden className="size-3.5 shrink-0" />
      ) : (
        <ClockIcon aria-hidden className="size-3.5 shrink-0" />
      )}
      <h2 className="shrink-0">{resolve(GROUP_LABELS[group])}</h2>
      <span className="shrink-0 tabular-nums text-muted-foreground/50">{count}</span>
      <Separator className="min-w-2 flex-1" />
    </div>
  );
}

/** The open run, which a link can name before the list has loaded it, or without it ever doing so. */
function OpenRun({
  repository,
  runId,
  listed,
  onControlled,
}: {
  repository: ActionsRepository;
  runId: number;
  listed: ActionsRunRowData | undefined;
  onControlled: () => void;
}) {
  const gt = useGT();
  const resolve = useMessages();
  const { environmentId, projectId, repositoryKey } = repository;
  const { data, error, failure, isPending, refresh } = useEnvironmentQuery(
    githubActionsEnvironment.run({ environmentId, input: { projectId, repositoryKey, runId } }),
  );
  const row = listed ?? (data === null ? null : { repository, run: data });
  if (row !== null) return <ActionsRunDetail row={row} onControlled={onControlled} />;
  return error === null ? (
    <div className="m-auto">
      <Spinner tone="muted" size="md" />
    </div>
  ) : (
    <PullRequestsUnavailableState
      icon={<CirclePlayIcon />}
      title={gt`Could not load this run`}
      error={githubActionsErrorText(failure, error, resolve)}
      refreshing={isPending}
      onRetry={refresh}
    />
  );
}

export function GitHubActionsPage() {
  const gt = useGT();
  const resolve = useMessages();
  const search = useSearch({ from: "/_chat/actions" });
  const navigate = useNavigate({ from: "/actions" });
  const supported = useGitHubActionsSupported();
  const repositories = useActionsRepositories();
  const nowMs = Date.parse(`${useNowMinute()}:00Z`);
  const updateSearch = (patch: Partial<ActionsSearch>) =>
    void navigate({ search: { ...search, ...patch } });

  const chosen = repositories.filter((item) => item.repositoryKey === search.runRepository);
  const shownRepositories = chosen.length > 0 ? chosen : repositories;
  const scopeKey = JSON.stringify([search.runRepository, search.runStatus, search.runWorkflow]);
  const [paging, setPaging] = useState({ scopeKey, pages: 1 });
  const pages = paging.scopeKey === scopeKey ? paging.pages : 1;
  const list = useActionsRunList({
    repositories: shownRepositories,
    status: search.runStatus,
    workflow: search.runWorkflow,
    pages,
  });
  useLiveRefresh(
    () => {
      if (list.isPending) return false;
      list.refresh();
    },
    {
      key: `github-actions:${scopeKey}`,
      enabled: shownRepositories.length > 0,
      intervalMs: list.rows.some(({ run }) => isActionActive(run))
        ? ACTIVE_REFRESH_MS
        : IDLE_REFRESH_MS,
    },
  );

  const query = useDebouncedValue(search.runQuery ?? "", 150);
  const rows = query ? list.rows.filter((row) => matchesRunQuery(row, query)) : list.rows;
  const groups = groupRuns(rows, nowMs);

  const openRepository = repositories.find(
    (item) => item.repositoryKey === search.openRunRepository,
  );
  const openKey =
    search.openRun !== undefined && openRepository
      ? `${openRepository.repositoryKey} ${search.openRun}`
      : null;
  const openRow = list.rows.find((row) => rowKey(row) === openKey);
  const closeRun = () => updateSearch({ openRun: undefined, openRunRepository: undefined });
  const selectRun = (row: ActionsRunRowData) =>
    updateSearch({ openRun: row.run.id, openRunRepository: row.repository.repositoryKey });

  const repositoryOptions: ReadonlyArray<PullRequestFilterOption<string>> = [
    { value: "", label: gt`All repositories`, Icon: FolderGit2Icon },
    ...repositories.map((item) => ({
      value: item.repositoryKey,
      label: item.name,
      Icon: FolderGit2Icon,
    })),
  ];
  const workflowNames = new Set(list.workflows);
  if (search.runWorkflow) workflowNames.add(search.runWorkflow);
  const workflowOptions: ReadonlyArray<PullRequestFilterOption<string>> = [
    { value: "", label: gt`All workflows`, Icon: LayersIcon },
    ...[...workflowNames].map((name) => ({ value: name, label: name, Icon: WorkflowIcon })),
  ];

  const loadMore = list.hasMore ? (
    <Button
      size="sm"
      variant="ghost-muted"
      className="self-start"
      disabled={list.isPending}
      onClick={() => setPaging({ scopeKey, pages: pages + 1 })}
    >
      {list.isPending ? <T>Loading…</T> : <T>Load more</T>}
    </Button>
  ) : null;

  const listBody = !supported ? (
    <PullRequestsUnavailableState
      icon={<CirclePlayIcon />}
      title={gt`GitHub Actions unavailable`}
      error={gt`Update this environment's T3 Code server to browse GitHub Actions.`}
    />
  ) : repositories.length === 0 ? (
    <Empty>
      <EmptyMedia variant="icon">
        <CirclePlayIcon />
      </EmptyMedia>
      <EmptyHeader>
        <EmptyTitle>
          <T>No GitHub repositories</T>
        </EmptyTitle>
        <EmptyDescription>
          <T>Add a project whose remote is on GitHub to see its workflow runs.</T>
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  ) : !list.answered && list.failures.length > 0 && !list.isPending ? (
    <PullRequestsUnavailableState
      icon={<CirclePlayIcon />}
      title={gt`Could not load runs`}
      error={githubActionsErrorText(list.failures[0]?.failure, null, resolve)}
      onRetry={list.refresh}
    />
  ) : !list.answered || (list.rows.length === 0 && list.isPending) ? (
    <PullRequestListGhost />
  ) : (
    <div className="flex flex-col gap-3">
      {list.failures.map(({ repository, failure }) => (
        <p
          key={repository.repositoryKey}
          className="rounded-lg border border-warning/30 bg-warning-surface px-3 py-2 text-xs"
        >
          {repository.name}: {githubActionsErrorText(failure, null, resolve)}
        </p>
      ))}
      {groups.length === 0 ? (
        <Empty>
          <EmptyMedia variant="icon">
            <CirclePlayIcon />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>
              {query ? <T>No loaded run matches that</T> : <T>No runs under these filters</T>}
            </EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        groups.map((group) => (
          <section key={group.key}>
            <GroupHeader group={group.key} count={group.rows.length} />
            {group.rows.map((row, index) => (
              <Fragment key={rowKey(row)}>
                {index > 0 ? <Separator /> : null}
                <ActionsRunRow
                  row={row}
                  selected={rowKey(row) === openKey}
                  showRepository={shownRepositories.length > 1}
                  onSelect={selectRun}
                />
              </Fragment>
            ))}
          </section>
        ))
      )}
      {loadMore}
    </div>
  );

  return (
    <SidebarInset
      {...workspaceAreaProps("actions", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="relative flex min-h-0 flex-1">
        <div className="@container/issue-list flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden bg-background">
          <WorkspacePageHeader
            electron={isElectron}
            reserveNativeControls={openKey === null}
            className="relative bg-background"
          >
            <WorkspaceBreadcrumb ariaLabel={gt`Actions breadcrumb`}>
              <WorkspaceBreadcrumbItem current>
                <h1 className="truncate">
                  <T context="page title, list of GitHub Actions runs">Actions</T>
                </h1>
              </WorkspaceBreadcrumbItem>
            </WorkspaceBreadcrumb>
          </WorkspacePageHeader>
          <div className="topbar-scroll-fade scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto">
            <WorkspacePageContainer width="expanded" className="min-h-full gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 basis-full @2xl/issue-list:min-w-48 @2xl/issue-list:basis-0 @2xl/issue-list:flex-1">
                  <PullRequestSearchInput
                    value={search.runQuery ?? ""}
                    label={gt`Search runs`}
                    placeholder={gt`Search runs, branches or people`}
                    onChange={(value) => updateSearch({ runQuery: value || undefined })}
                    onSubmit={(value) => updateSearch({ runQuery: value || undefined })}
                  />
                </div>
                <PullRequestCompactFilterMenu
                  label={gt`Filter by status`}
                  triggerIcon={<ListFilterIcon aria-hidden className="size-4" />}
                  triggerLabel={
                    search.runStatus === undefined
                      ? gt({ context: "button that filters runs by status" })`Status`
                      : (resolveFilterOptions(STATUS_OPTIONS, resolve).find(
                          (option) => option.value === search.runStatus,
                        )?.label ?? "")
                  }
                  outlined
                  value={search.runStatus ?? "all"}
                  options={resolveFilterOptions(STATUS_OPTIONS, resolve)}
                  onChange={(status) =>
                    updateSearch({ runStatus: status === "all" ? undefined : status })
                  }
                />
                <PullRequestCompactFilterMenu
                  label={gt`Filter by workflow`}
                  triggerIcon={<WorkflowIcon aria-hidden className="size-4" />}
                  triggerLabel={
                    search.runWorkflow ??
                    gt({ context: "button that filters runs by workflow" })`Workflow`
                  }
                  outlined
                  value={search.runWorkflow ?? ""}
                  options={workflowOptions}
                  onChange={(name) => updateSearch({ runWorkflow: name || undefined })}
                />
                {repositories.length > 1 ? (
                  <PullRequestCompactFilterMenu
                    label={gt`Filter by repository`}
                    outlined
                    className="max-w-56"
                    value={search.runRepository ?? ""}
                    options={repositoryOptions}
                    onChange={(key) =>
                      updateSearch({ runRepository: key || undefined, runWorkflow: undefined })
                    }
                  />
                ) : null}
                <Button
                  size="icon"
                  variant="outline"
                  aria-label={gt`Refresh runs`}
                  onClick={list.refresh}
                  disabled={list.isPending}
                >
                  <RefreshIcon size="md" refreshing={list.isPending} />
                </Button>
              </div>
              {listBody}
            </WorkspacePageContainer>
          </div>
        </div>
        {openKey !== null && openRepository && search.openRun !== undefined ? (
          <PreviewPanelShell
            workspaceArea
            workspaceFocusKey={`actions:${openKey}`}
            workspaceLabel={gt`Workflow run`}
            mode="inline"
            widthStorageKey="t3code:actions-panel-width"
            defaultWidth={typeof window === "undefined" ? 640 : Math.floor(window.innerWidth / 2)}
          >
            <div
              className={cn(
                "flex h-[var(--workspace-topbar-height)] min-h-[var(--workspace-topbar-height)] shrink-0 items-center gap-2 pr-3 pl-4",
                isElectron && "drag-region wco:pr-(--workspace-native-controls-inset)",
              )}
            >
              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                {openRow ? `${openRow.run.name} #${openRow.run.number}` : gt`Workflow run`}
              </span>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={gt`Close run`}
                className="[-webkit-app-region:no-drag]"
                onClick={closeRun}
              >
                <XIcon />
              </Button>
            </div>
            <OpenRun
              key={openKey}
              repository={openRepository}
              runId={search.openRun}
              listed={openRow}
              onControlled={list.refresh}
            />
          </PreviewPanelShell>
        ) : null}
      </div>
    </SidebarInset>
  );
}
