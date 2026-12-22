import {
  GitCommandError,
  type GitGraphClientMessage,
  GitGraphHostEvent,
  type GitGraphOpenInput,
  type GitGraphSendInput,
  type ReviewDiffPreviewError,
} from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import * as ServerConfig from "../config.ts";
import * as ReviewService from "../review/ReviewService.ts";

const decodeHostEvent = Schema.decodeUnknownEffect(Schema.fromJsonString(GitGraphHostEvent));

export class GitGraphService extends Context.Service<
  GitGraphService,
  {
    /** Runs the extension until the stream is closed. */
    readonly open: (
      input: GitGraphOpenInput,
    ) => Stream.Stream<GitGraphHostEvent, ReviewDiffPreviewError>;
    readonly send: (input: GitGraphSendInput) => Effect.Effect<void, GitCommandError>;
  }
>()("t3/gitGraph/GitGraphService") {}

/** @public */
export const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const path = yield* Path.Path;
  const review = yield* ReviewService.ReviewService;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const isExecutable = yield* HostProcess.IsExecutable;
  const executablePath = yield* HostProcess.ExecutablePath;
  const environment = yield* HostProcess.Environment;
  const sessions = new Map<string, Queue.Queue<GitGraphClientMessage, Cause.Done>>();

  const hostError = (cwd: string, detail: string, cause?: unknown) =>
    new GitCommandError({
      operation: "GitGraphService.open",
      command: "git-graph",
      cwd,
      detail,
      ...(cause === undefined ? {} : { cause }),
    });

  const hostArguments = Effect.gen(function* () {
    const fromSource = import.meta.url.endsWith(".ts");
    return [
      ...(fromSource ? ["--experimental-strip-types"] : []),
      yield* path.fromFileUrl(
        new URL(fromSource ? "../git-graph-host.ts" : "./git-graph-host.mjs", import.meta.url),
      ),
    ];
  });

  const open: GitGraphService["Service"]["open"] = (input) =>
    Stream.unwrap(
      Effect.gen(function* () {
        yield* review.assertGitWorkspace({ cwd: input.cwd });
        if (isExecutable) {
          return yield* hostError(
            input.cwd,
            "Git Graph needs the desktop app or the npm build of the T3 Code server.",
          );
        }
        const messages = yield* Queue.unbounded<GitGraphClientMessage, Cause.Done>();
        yield* Effect.acquireRelease(
          Effect.sync(() => sessions.set(input.sessionId, messages)),
          () =>
            Effect.sync(() => {
              if (sessions.get(input.sessionId) === messages) sessions.delete(input.sessionId);
            }),
        );
        const child = yield* spawner.spawn(
          ChildProcess.make(
            executablePath,
            [...(yield* hostArguments), input.cwd, path.join(config.stateDir, "git-graph")],
            {
              env: { ...environment, ELECTRON_RUN_AS_NODE: "1" },
              stdin: Stream.fromQueue(messages).pipe(
                Stream.map((message) => `${JSON.stringify(message)}\n`),
                Stream.encodeText,
              ),
              stdout: "pipe",
              stderr: "pipe",
            },
          ),
        );
        // The extension logs every Git command it runs; an unread pipe would stall it.
        yield* child.stderr.pipe(Stream.runDrain, Effect.ignore, Effect.forkScoped);
        return child.stdout.pipe(
          Stream.decodeText(),
          Stream.splitLines,
          Stream.mapEffect((line) => decodeHostEvent(line)),
          Stream.concat(
            Stream.fail(hostError(input.cwd, "The Git Graph process stopped unexpectedly.")),
          ),
        );
      }).pipe(
        Effect.catchTags({
          PlatformError: (cause) =>
            Effect.fail(hostError(input.cwd, "Could not start Git Graph.", cause)),
          BadArgument: (cause) =>
            Effect.fail(hostError(input.cwd, "Could not start Git Graph.", cause)),
        }),
      ),
    ).pipe(
      Stream.catchTags({
        PlatformError: (cause) =>
          Stream.fail(hostError(input.cwd, "Lost the Git Graph process.", cause)),
        SchemaError: (cause) =>
          Stream.fail(hostError(input.cwd, "Git Graph sent an unreadable event.", cause)),
      }),
      Stream.takeUntil((event) => event.type === "failed"),
    );

  const send: GitGraphService["Service"]["send"] = Effect.fn("GitGraphService.send")(
    function* (input) {
      const messages = sessions.get(input.sessionId);
      if (messages === undefined) {
        return yield* new GitCommandError({
          operation: "GitGraphService.send",
          command: "git-graph",
          cwd: "",
          detail: "This Git graph is no longer open.",
        });
      }
      yield* Queue.offer(messages, input.message);
    },
  );

  return GitGraphService.of({ open, send });
});

export const layer = Layer.effect(GitGraphService, make);
