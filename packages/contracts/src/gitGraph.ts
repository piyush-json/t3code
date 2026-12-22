import * as Schema from "effect/Schema";

import { NonBlankString, TrimmedNonEmptyString } from "./baseSchemas.ts";

const GitGraphSessionId = TrimmedNonEmptyString.check(Schema.isMaxLength(128));

/** Sent by the Git Graph extension host to the panel that shows it. */
export const GitGraphHostEvent = Schema.Union([
  Schema.Struct({ type: Schema.Literal("installing") }),
  Schema.Struct({ type: Schema.Literal("failed"), detail: Schema.String }),
  Schema.Struct({ type: Schema.Literal("html"), html: Schema.String }),
  /** For the extension's own page. */
  Schema.Struct({ type: Schema.Literal("message"), message: Schema.Unknown }),
  Schema.Struct({
    type: Schema.Literal("notice"),
    level: Schema.Literals(["info", "error"]),
    text: Schema.String,
  }),
  Schema.Struct({ type: Schema.Literal("copy"), text: Schema.String }),
  Schema.Struct({ type: Schema.Literal("openExternal"), url: Schema.String }),
  /** `path` is relative to the workspace. */
  Schema.Struct({ type: Schema.Literal("openFile"), path: Schema.String }),
  Schema.Struct({ type: Schema.Literal("openChanges") }),
  Schema.Struct({
    type: Schema.Literal("document"),
    title: Schema.String,
    path: Schema.String,
    contents: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("diff"),
    title: Schema.String,
    oldPath: Schema.String,
    path: Schema.String,
    oldContents: Schema.String,
    newContents: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("terminal"),
    cwd: Schema.String,
    command: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({
    type: Schema.Literal("prompt"),
    id: Schema.String,
    title: Schema.String,
    placeholder: Schema.String,
    value: Schema.String,
    password: Schema.Boolean,
  }),
]);
export type GitGraphHostEvent = typeof GitGraphHostEvent.Type;

export const GitGraphClientMessage = Schema.Union([
  /** From the extension's own page. */
  Schema.Struct({ type: Schema.Literal("webview"), message: Schema.Unknown }),
  Schema.Struct({
    type: Schema.Literal("promptAnswer"),
    id: Schema.String,
    value: Schema.NullOr(Schema.String),
  }),
]);
export type GitGraphClientMessage = typeof GitGraphClientMessage.Type;

export const GitGraphOpenInput = Schema.Struct({
  cwd: NonBlankString,
  /** Chosen by the client; `gitGraph.send` names it. */
  sessionId: GitGraphSessionId,
});
export type GitGraphOpenInput = typeof GitGraphOpenInput.Type;

export const GitGraphSendInput = Schema.Struct({
  sessionId: GitGraphSessionId,
  message: GitGraphClientMessage,
});
export type GitGraphSendInput = typeof GitGraphSendInput.Type;
