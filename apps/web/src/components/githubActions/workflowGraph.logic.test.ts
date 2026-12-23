import type { GitHubActionsJob, GitHubActionsWorkflowJob } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { layoutWorkflowGraph } from "./workflowGraph.logic";

let nextId = 1;
const job = (name: string): GitHubActionsJob => ({
  id: nextId++,
  name,
  status: "completed",
  conclusion: "success",
  startedAt: null,
  completedAt: null,
  steps: [],
  url: null,
});
const declare = (
  id: string,
  needs: string[] = [],
  name: string | null = null,
): GitHubActionsWorkflowJob => ({ id, needs, name });

const shape = (graph: ReturnType<typeof layoutWorkflowGraph>) =>
  graph?.cards.map((card) => [card.x, card.nodes.map((node) => [node.label, node.jobs.length])]);

describe("layoutWorkflowGraph", () => {
  it("draws jobs after what they wait for and shares a card between equals", () => {
    const graph = layoutWorkflowGraph(
      [
        declare("changes"),
        declare("lint", ["changes"]),
        declare("test", ["changes"], "Test ${{ matrix.shard }}"),
        declare("done", ["changes", "lint", "test"], "Done"),
      ],
      ["changes", "lint", "Test 1", "Test 2", "Done"].map(job),
    );
    expect(shape(graph)).toEqual([
      [0, [["changes", 1]]],
      [
        232,
        [
          ["lint", 1],
          ["Test", 2],
        ],
      ],
      [464, [["Done", 1]]],
    ]);
    // "changes" reaches "done" through the others, so it needs no line of its own.
    expect(graph?.edges).toHaveLength(2);
  });

  it("keeps a line that skips a column clear of the cards in it", () => {
    const graph = layoutWorkflowGraph(
      [declare("a"), declare("b", ["a"]), declare("lint"), declare("done", ["b", "lint"])],
      [],
    );
    const lint = graph?.cards.find((card) => card.nodes[0]?.id === "lint");
    const between = graph?.cards.find((card) => card.nodes[0]?.id === "b");
    const lane = Number(
      /^M\S+ \S+C\S+ \S+ \S+ \S+ \S+ ([-\d.]+)H/u.exec(
        graph?.edges.find((edge) => edge.from === lint?.id)?.path ?? "",
      )?.[1],
    );
    expect(lane < between!.y || lane > between!.y + between!.height).toBe(true);
  });

  it("matches matrix, called and unknown jobs", () => {
    const graph = layoutWorkflowGraph(
      [declare("test"), declare("test-web"), declare("deploy", ["test"], "Deploy")],
      ["test (18, linux)", "test (20, linux)", "test-web", "Deploy / upload", "stray"].map(job),
    );
    const counts = graph?.cards.flatMap((card) =>
      card.nodes.map((node) => `${node.label}:${node.jobs.length}`),
    );
    expect(counts?.toSorted()).toEqual(["Deploy:1", "stray:1", "test-web:1", "test:2"]);
  });

  it("survives a cycle and has nothing to draw without a file", () => {
    expect(layoutWorkflowGraph([declare("a", ["b"]), declare("b", ["a"])], [])).not.toBeNull();
    expect(layoutWorkflowGraph(null, [job("a"), job("b")])).toBeNull();
    expect(layoutWorkflowGraph([declare("only")], [job("only")])).toBeNull();
  });
});
