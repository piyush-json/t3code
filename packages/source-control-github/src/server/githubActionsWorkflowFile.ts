import type { GitHubActionsWorkflowJob } from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { parse as parseYaml } from "yaml";

const Needs = Schema.Union([Schema.String, Schema.Array(Schema.String)]);
const decodeFile = Schema.decodeUnknownOption(
  Schema.Struct({ jobs: Schema.Record(Schema.String, Schema.Unknown) }),
);
const decodeJob = Schema.decodeUnknownOption(
  Schema.Struct({
    name: Schema.optionalKey(Schema.NullOr(Schema.Union([Schema.String, Schema.Number]))),
    needs: Schema.optionalKey(Schema.NullOr(Needs)),
  }),
);

/** The jobs a workflow file declares, in file order, or null when it is not a workflow. */
export function workflowFileJobs(source: string): ReadonlyArray<GitHubActionsWorkflowJob> | null {
  let parsed: unknown;
  try {
    // GitHub accepts anchors; the cap stops a small file expanding into a huge one.
    parsed = parseYaml(source, { maxAliasCount: 100, logLevel: "silent" });
  } catch {
    return null;
  }
  const file = decodeFile(parsed);
  if (Option.isNone(file)) return null;
  return Object.entries(file.value.jobs).map(([id, value]) => {
    const job = Option.getOrNull(decodeJob(value));
    const needs = job?.needs ?? [];
    return {
      id,
      name: job?.name == null ? null : String(job.name),
      needs: typeof needs === "string" ? [needs] : needs,
    };
  });
}
