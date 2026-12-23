import type { GitHubActionsJob, GitHubActionsWorkflowJob } from "@t3tools/contracts";

export const GRAPH_ROW_HEIGHT = 30;
export const GRAPH_CARD_PADDING = 5;
export const GRAPH_CARD_WIDTH = 188;
const COLUMN_GAP = 44;
const CARD_GAP = 14;

/** One job of the workflow file, with every job of the run it started: a matrix starts several. */
export interface GraphNode {
  readonly id: string;
  readonly label: string;
  readonly jobs: ReadonlyArray<GitHubActionsJob>;
}

/** Jobs that wait for the same jobs and hold up the same jobs share one card, as on GitHub. */
export interface GraphCard {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly height: number;
  readonly nodes: ReadonlyArray<GraphNode>;
}

export interface GraphEdge {
  readonly from: string;
  readonly to: string;
  readonly path: string;
}

export interface WorkflowGraph {
  readonly cards: ReadonlyArray<GraphCard>;
  readonly edges: ReadonlyArray<GraphEdge>;
  readonly width: number;
  readonly height: number;
}

const EXPRESSION = /\$\{\{.*?\}\}/gu;
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** How surely a run's job came from a declared one; 0 is not at all. */
function matchScore(declared: GitHubActionsWorkflowJob, jobName: string): number {
  let best = 0;
  for (const base of declared.name === null ? [declared.id] : [declared.name, declared.id]) {
    if (base === jobName) return Number.MAX_SAFE_INTEGER;
    const literals = base.split(EXPRESSION);
    const pattern = literals.map(escaped).join(".*?");
    const kind = new RegExp(`^${pattern}$`, "u").test(jobName)
      ? 3
      : new RegExp(`^${pattern} \\(.*\\)$`, "u").test(jobName)
        ? 2
        : // A reusable workflow's jobs are named after the job that called it.
          new RegExp(`^${pattern}(?: \\(.*\\))? / `, "u").test(jobName)
          ? 1
          : 0;
    if (kind > 0) best = Math.max(best, literals.join("").length * 4 + kind);
  }
  return best;
}

function nodeLabel(
  declared: GitHubActionsWorkflowJob,
  jobs: ReadonlyArray<GitHubActionsJob>,
): string {
  const only = jobs.length === 1 ? jobs[0]?.name : undefined;
  if (declared.name === null) return only ?? declared.id;
  if (!declared.name.includes("${{")) return declared.name;
  if (only !== undefined && !only.includes("${{")) return only;
  // "Test ${{ matrix.shard }}" speaks for all its shards as "Test".
  const literal = declared.name
    .replace(EXPRESSION, "")
    .replace(/[\s\-–—/|:,()[\]]+$/u, "")
    .trim();
  return literal || declared.id;
}

/** Null when the workflow file says nothing about how the jobs connect. */
export function layoutWorkflowGraph(
  declared: ReadonlyArray<GitHubActionsWorkflowJob> | null,
  jobs: ReadonlyArray<GitHubActionsJob>,
): WorkflowGraph | null {
  if (declared === null || declared.length === 0) return null;
  const jobsByDeclared = new Map<string, GitHubActionsJob[]>();
  const strays: GitHubActionsJob[] = [];
  for (const job of jobs) {
    let owner: string | null = null;
    let ownerScore = 0;
    for (const candidate of declared) {
      const score = matchScore(candidate, job.name);
      if (score > ownerScore) {
        owner = candidate.id;
        ownerScore = score;
      }
    }
    if (owner === null) strays.push(job);
    else jobsByDeclared.set(owner, [...(jobsByDeclared.get(owner) ?? []), job]);
  }
  const nodes = [
    ...declared.map((job): GraphNode => {
      const started = jobsByDeclared.get(job.id) ?? [];
      return { id: job.id, label: nodeLabel(job, started), jobs: started };
    }),
    ...strays.map((job): GraphNode => ({ id: `run-job:${job.id}`, label: job.name, jobs: [job] })),
  ];
  if (nodes.length < 2) return null;

  const known = new Set(declared.map((job) => job.id));
  const needs = new Map(
    declared.map((job) => [
      job.id,
      [...new Set(job.needs)].filter((id) => known.has(id) && id !== job.id),
    ]),
  );
  const ancestorsById = new Map<string, ReadonlySet<string>>();
  const ancestorsOf = (id: string, path: ReadonlySet<string> = new Set()): ReadonlySet<string> => {
    const found = ancestorsById.get(id);
    if (found) return found;
    const ancestors = new Set<string>();
    // GitHub refuses a file with a cycle, but the graph must not hang on one.
    if (path.has(id)) return ancestors;
    const nextPath = new Set(path).add(id);
    for (const need of needs.get(id) ?? []) {
      ancestors.add(need);
      for (const ancestor of ancestorsOf(need, nextPath)) ancestors.add(ancestor);
    }
    ancestorsById.set(id, ancestors);
    return ancestors;
  };
  const columnById = new Map<string, number>();
  const columnOf = (id: string, path: ReadonlySet<string> = new Set()): number => {
    const found = columnById.get(id);
    if (found !== undefined) return found;
    if (path.has(id)) return 0;
    const nextPath = new Set(path).add(id);
    const column = Math.max(
      0,
      ...(needs.get(id) ?? []).map((need) => columnOf(need, nextPath) + 1),
    );
    columnById.set(id, column);
    return column;
  };
  // A line that another path already implies only adds clutter.
  const directNeeds = new Map(
    nodes.map(({ id }) => {
      const all = needs.get(id) ?? [];
      return [
        id,
        all.filter((need) => !all.some((other) => other !== need && ancestorsOf(other).has(need))),
      ] as const;
    }),
  );
  const dependents = new Map<string, string[]>();
  for (const [id, direct] of directNeeds) {
    for (const need of direct) dependents.set(need, [...(dependents.get(need) ?? []), id]);
  }

  const groups = new Map<
    string,
    { column: number; nodes: GraphNode[]; needs: readonly string[] }
  >();
  for (const node of nodes) {
    const column = columnOf(node.id);
    const direct = directNeeds.get(node.id) ?? [];
    const key = JSON.stringify([
      column,
      direct.toSorted(),
      (dependents.get(node.id) ?? []).toSorted(),
    ]);
    const group = groups.get(key);
    if (group) group.nodes.push(node);
    else groups.set(key, { column, nodes: [node], needs: direct });
  }
  const columns: Array<Array<[string, { nodes: GraphNode[]; needs: readonly string[] }]>> = [];
  for (const [key, group] of groups) (columns[group.column] ??= []).push([key, group]);

  const heightOf = (count: number) => count * GRAPH_ROW_HEIGHT + GRAPH_CARD_PADDING * 2;
  const columnHeight = (column: (typeof columns)[number]) =>
    column.reduce((sum, [, group]) => sum + heightOf(group.nodes.length), 0) +
    CARD_GAP * (column.length - 1);
  const filled = columns.filter((column) => column !== undefined);
  const height = Math.max(...filled.map(columnHeight));
  const cards: GraphCard[] = [];
  const cardByNode = new Map<string, GraphCard>();
  const middle = (card: GraphCard) => card.y + card.height / 2;
  const needsOfCard = new Map<string, ReadonlySet<GraphCard>>();
  filled.forEach((column, index) => {
    const placed = column.map(([id, group]) => {
      const sources = new Set(group.needs.flatMap((need) => cardByNode.get(need) ?? []));
      needsOfCard.set(id, sources);
      const position =
        sources.size === 0
          ? Number.POSITIVE_INFINITY
          : [...sources].reduce((sum, card) => sum + middle(card), 0) / sources.size;
      return { id, group, position };
    });
    placed.sort((a, b) => (a.position === b.position ? 0 : a.position - b.position));
    let y = (height - columnHeight(column)) / 2;
    for (const { id, group } of placed) {
      const card: GraphCard = {
        id,
        x: index * (GRAPH_CARD_WIDTH + COLUMN_GAP),
        y,
        height: heightOf(group.nodes.length),
        nodes: group.nodes,
      };
      y += card.height + CARD_GAP;
      cards.push(card);
      for (const node of group.nodes) cardByNode.set(node.id, card);
    }
  });
  const cardColumns = filled.map((_, index) =>
    cards.filter((card) => card.x === index * (GRAPH_CARD_WIDTH + COLUMN_GAP)),
  );
  // A line past a column runs between its cards; behind one it would seem to end there.
  const laneThrough = (column: ReadonlyArray<GraphCard>, wanted: number): number => {
    const top = Math.min(...column.map((card) => card.y)) - CARD_GAP / 2;
    const lanes = [top, ...column.map((card) => card.y + card.height + CARD_GAP / 2)];
    return lanes.reduce((best, lane) =>
      Math.abs(lane - wanted) < Math.abs(best - wanted) ? lane : best,
    );
  };
  const bend = COLUMN_GAP / 2;
  const curve = (x1: number, y1: number, x2: number, y2: number) =>
    `C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`;
  const edges = cards.flatMap((card) =>
    [...(needsOfCard.get(card.id) ?? [])].map((source): GraphEdge => {
      const passed = cardColumns.filter(
        (column) => (column[0]?.x ?? 0) > source.x && (column[0]?.x ?? 0) < card.x,
      );
      let x = source.x + GRAPH_CARD_WIDTH;
      let y = middle(source);
      let path = `M${x} ${y}`;
      for (const column of passed) {
        const left = column[0]?.x ?? x;
        const lane = laneThrough(column, y);
        path += `${curve(x, y, left, lane)}H${left + GRAPH_CARD_WIDTH}`;
        x = left + GRAPH_CARD_WIDTH;
        y = lane;
      }
      return { from: source.id, to: card.id, path: path + curve(x, y, card.x, middle(card)) };
    }),
  );
  return {
    cards,
    edges,
    width: filled.length * GRAPH_CARD_WIDTH + (filled.length - 1) * COLUMN_GAP,
    height,
  };
}
