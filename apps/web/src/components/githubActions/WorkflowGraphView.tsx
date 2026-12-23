import { useGT, useMessages } from "gt-react";
import { useState } from "react";

import { cn } from "~/lib/utils";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { ActionDuration, ActionStatusIcon, actionStatusLabel } from "./ActionStatus";
import { combinedActionStatus, isActionActive } from "./githubActions.logic";
import {
  GRAPH_CARD_PADDING,
  GRAPH_CARD_WIDTH,
  GRAPH_ROW_HEIGHT,
  type GraphNode,
  type WorkflowGraph,
} from "./workflowGraph.logic";

function GraphNodeRow({
  node,
  onOpenJob,
}: {
  node: GraphNode;
  onOpenJob: (jobId: number) => void;
}) {
  const gt = useGT();
  const resolve = useMessages();
  const status = combinedActionStatus(node.jobs);
  const word = status === null ? gt`Not started` : actionStatusLabel(status, resolve);
  const target = node.jobs.find((job) => combinedActionStatus([job]) === status);
  const only = node.jobs.length === 1 ? node.jobs[0] : undefined;
  const button = (
    <button
      type="button"
      disabled={target === undefined}
      onClick={() => {
        if (target) onOpenJob(target.id);
      }}
      style={{ height: GRAPH_ROW_HEIGHT }}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 text-left text-xs",
        "focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
        target === undefined ? "text-muted-foreground" : "cursor-pointer hover:bg-accent/60",
      )}
    >
      <ActionStatusIcon status={status} />
      <span className="min-w-0 flex-1 truncate">{node.label}</span>
      <span className="sr-only">{word}</span>
      <span className="shrink-0 font-mono text-2xs tabular-nums text-muted-foreground">
        {only ? (
          only.conclusion === "skipped" ? null : (
            <ActionDuration
              startedAt={only.startedAt}
              completedAt={only.completedAt}
              running={isActionActive(only) && only.status === "in_progress"}
            />
          )
        ) : node.jobs.length > 1 ? (
          `×${node.jobs.length}`
        ) : null}
      </span>
    </button>
  );
  return <SharedTooltipTrigger render={button} label={`${node.label}: ${word}`} disabled={false} />;
}

/** The run's jobs drawn left to right in the order they wait for each other. */
export function WorkflowGraphView({
  graph,
  onOpenJob,
}: {
  graph: WorkflowGraph;
  onOpenJob: (jobId: number) => void;
}) {
  const gt = useGT();
  const [hovered, setHovered] = useState<string | null>(null);
  return (
    <div
      role="group"
      aria-label={gt`Workflow graph`}
      className="scrollbar-gutter-both max-h-96 overflow-auto rounded-lg border border-border/60 bg-muted/20"
    >
      <div className="w-max min-w-full p-4">
        <div className="relative mx-auto" style={{ width: graph.width, height: graph.height }}>
          <svg
            aria-hidden
            width={graph.width}
            height={graph.height}
            className="absolute inset-0 overflow-visible"
          >
            {graph.edges.map((edge) => (
              <path
                key={`${edge.from} ${edge.to}`}
                d={edge.path}
                fill="none"
                strokeWidth={1.5}
                className={
                  hovered === edge.from || hovered === edge.to
                    ? "stroke-primary"
                    : "stroke-muted-foreground/35"
                }
              />
            ))}
          </svg>
          {graph.cards.map((card) => {
            const entered = graph.edges.some((edge) => edge.to === card.id);
            const left = graph.edges.some((edge) => edge.from === card.id);
            const dot =
              "absolute top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-muted-foreground/60";
            return (
              <div
                key={card.id}
                className="absolute rounded-lg border border-border bg-background shadow-xs"
                style={{
                  left: card.x,
                  top: card.y,
                  width: GRAPH_CARD_WIDTH,
                  height: card.height,
                  // The border is inside the height, so the rows keep theirs.
                  padding: GRAPH_CARD_PADDING - 1,
                }}
                onPointerEnter={() => setHovered(card.id)}
                onPointerLeave={() => setHovered(null)}
              >
                {entered ? <span aria-hidden className={cn(dot, "-left-1")} /> : null}
                {card.nodes.map((node) => (
                  <GraphNodeRow key={node.id} node={node} onOpenJob={onOpenJob} />
                ))}
                {left ? <span aria-hidden className={cn(dot, "-right-1")} /> : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
