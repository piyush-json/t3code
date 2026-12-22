import type { GitGraphClientMessage, GitGraphHostEvent, ScopedThreadRef } from "@t3tools/contracts";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { T, useGT } from "gt-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { useRenderedAppearance } from "~/hooks/useTheme";
import { randomUUID } from "~/lib/utils";
import { readLocalApi } from "~/localApi";
import { useRightPanelStore } from "~/rightPanelStore";
import { useProject, useQuietThreadShell, useServerConfigs } from "~/state/entities";
import { reviewEnvironment } from "~/state/review";
import { useAtomCommand } from "~/state/use-atom-command";
import { useThreadTerminalActions } from "../terminal/useThreadTerminalActions";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { GitGraphFileView, type GitGraphFile } from "./GitGraphFileView";
import { GitGraphPrompt, type GitGraphPromptRequest } from "./GitGraphPrompt";
import { gitGraphDocument, isGitGraphFrameMessage } from "./gitGraphDocument";
import { readGitGraphTheme } from "./gitGraphTheme";

const RECONNECT_DELAY_MS = 2_000;
const SPLIT_DIFF_MIN_WIDTH = 900;

/** What the extension would keep in VS Code's webview state; survives closing the tab. */
const viewStates = new Map<string, unknown>();

const isServerFailure = (error: unknown): error is Error =>
  error instanceof Error &&
  "_tag" in error &&
  typeof error._tag === "string" &&
  /^(?:Git|Vcs|EnvironmentAuthorization)/.test(error._tag);

type GraphStatus =
  | { readonly kind: "loading"; readonly installing: boolean }
  | { readonly kind: "ready" }
  | { readonly kind: "failed"; readonly detail: string };

function GitGraphView(props: { threadRef: ScopedThreadRef; cwd: string }) {
  const { cwd, threadRef } = props;
  const { environmentId } = threadRef;
  const stateKey = `${environmentId}:${cwd}`;
  const gt = useGT();
  const appearance = useRenderedAppearance();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const sessionRef = useRef<string | null>(null);
  const [document_, setDocument] = useState<string | null>(null);
  const [status, setStatus] = useState<GraphStatus>({ kind: "loading", installing: false });
  const [attempt, setAttempt] = useState(0);
  const [file, setFile] = useState<GitGraphFile | null>(null);
  const [fileOpensWide, setFileOpensWide] = useState(false);
  const [prompts, setPrompts] = useState<ReadonlyArray<GitGraphPromptRequest>>([]);
  const openGraph = useAtomCommand(reviewEnvironment.openGitGraph, { reportFailure: false });
  const sendToGraph = useAtomCommand(reviewEnvironment.sendToGitGraph, { reportFailure: false });
  const terminal = useThreadTerminalActions(threadRef);

  const send = (message: GitGraphClientMessage) => {
    const sessionId = sessionRef.current;
    if (sessionId !== null) void sendToGraph({ environmentId, input: { sessionId, message } });
  };

  const openTerminal = async (location: string, command: string | null) => {
    const launched = terminal.launchTerminal({
      place: (terminalId) => useRightPanelStore.getState().openTerminal(threadRef, terminalId),
      location: { cwd: location, worktreePath: null },
    });
    if (!launched) {
      toastManager.add({ type: "error", title: gt`Could not open a terminal` });
      return;
    }
    const opened = await launched.result;
    if (opened._tag === "Success" && command !== null) {
      await terminal.writeToTerminal(launched.terminalId, `${command}\r`);
    }
  };

  const openExternal = (url: string) => {
    if (!/^(?:https?|mailto):/.test(url)) return;
    void readLocalApi()?.shell.openExternal(url);
  };

  const receive = useEffectEvent((event: GitGraphHostEvent) => {
    switch (event.type) {
      case "installing":
        setStatus({ kind: "loading", installing: true });
        return;
      case "failed":
        setStatus({ kind: "failed", detail: event.detail });
        return;
      case "html":
        setDocument(
          gitGraphDocument(event.html, viewStates.get(stateKey), readGitGraphTheme(appearance)),
        );
        setStatus({ kind: "ready" });
        return;
      case "message":
        // The sandboxed page has an opaque origin, which only "*" can address.
        frameRef.current?.contentWindow?.postMessage(event.message, "*");
        return;
      case "notice":
        toastManager.add({
          type: event.level,
          title: gt`Git graph`,
          description: event.text,
        });
        return;
      case "copy":
        void writeTextToClipboard(event.text).catch((error: unknown) =>
          toastManager.add({ type: "error", title: String(error) }),
        );
        return;
      case "openExternal":
        openExternal(event.url);
        return;
      case "openFile":
        useRightPanelStore.getState().openFile(threadRef, event.path);
        return;
      case "openChanges":
        useRightPanelStore.getState().open(threadRef, "diff");
        return;
      case "terminal":
        void openTerminal(event.cwd, event.command);
        return;
      case "document":
      case "diff":
        setFileOpensWide((frameRef.current?.clientWidth ?? 0) >= SPLIT_DIFF_MIN_WIDTH);
        setFile(event);
        return;
      case "prompt":
        setPrompts((current) => [...current, event]);
        return;
    }
  });

  const run = useEffectEvent((sessionId: string, signal: AbortSignal) =>
    openGraph(
      {
        environmentId,
        input: {
          input: { cwd, sessionId },
          onEvent: (event) => {
            if (!signal.aborted) receive(event);
          },
        },
      },
      { signal },
    ),
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Holds the extension process open until unmount.
  useEffect(() => {
    const controller = new AbortController();
    const sessionId = `${attempt}-${randomUUID()}`;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    sessionRef.current = sessionId;
    void run(sessionId, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setPrompts([]);
      if (result._tag === "Failure") {
        const error = squashAtomCommandFailure(result);
        if (isServerFailure(error)) {
          setStatus({
            kind: "failed",
            detail: "detail" in error && error.detail ? String(error.detail) : error.message,
          });
          return;
        }
        // The connection dropped. The page keeps showing its last graph until the next session.
        reconnect = setTimeout(() => setAttempt((current) => current + 1), RECONNECT_DELAY_MS);
      }
    });
    return () => {
      controller.abort();
      clearTimeout(reconnect);
      if (sessionRef.current === sessionId) sessionRef.current = null;
    };
  }, [attempt]);

  const receiveFrameMessage = useEffectEvent((event: MessageEvent<unknown>) => {
    if (event.source !== frameRef.current?.contentWindow || !isGitGraphFrameMessage(event.data)) {
      return;
    }
    switch (event.data.t3GitGraph) {
      case "message":
        send({ type: "webview", message: event.data.message });
        return;
      case "state":
        viewStates.set(stateKey, event.data.state);
        return;
      case "link":
        openExternal(event.data.url);
        return;
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Listens to the sandboxed page.
  useEffect(() => {
    const listener = (event: MessageEvent<unknown>) => receiveFrameMessage(event);
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Keeps the sandboxed page's colors in step with the app.
  useEffect(() => {
    const update = () =>
      frameRef.current?.contentWindow?.postMessage(
        { t3GitGraphTheme: readGitGraphTheme(appearance) },
        "*",
      );
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme-id"],
    });
    return () => observer.disconnect();
  }, [appearance]);

  const prompt = prompts[0];
  return (
    <div className="relative flex h-full min-h-0 flex-col">
      {status.kind === "ready" && document_ !== null ? (
        <iframe
          ref={frameRef}
          title={gt`Git graph`}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          srcDoc={document_}
          className="min-h-0 w-full flex-1 border-0"
        />
      ) : (
        <div
          role="status"
          className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center text-sm text-muted-foreground"
        >
          {status.kind === "failed" ? (
            <>
              <p className="wrap-anywhere">{status.detail}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setStatus({ kind: "loading", installing: false });
                  setAttempt(attempt + 1);
                }}
              >
                <T>Try again</T>
              </Button>
            </>
          ) : status.kind === "loading" && status.installing ? (
            <T>Downloading Git Graph from Open VSX…</T>
          ) : (
            <T>Loading</T>
          )}
        </div>
      )}
      {file !== null ? (
        <GitGraphFileView
          key={`${file.path}:${file.title}`}
          file={file}
          wide={fileOpensWide}
          onClose={() => {
            setFile(null);
            frameRef.current?.focus();
          }}
        />
      ) : null}
      {prompt ? (
        <GitGraphPrompt
          key={prompt.id}
          request={prompt}
          onAnswer={(value) => {
            setPrompts((current) => current.slice(1));
            send({ type: "promptAnswer", id: prompt.id, value });
          }}
        />
      ) : null}
    </div>
  );
}

export default function GitGraphPanel({ threadRef }: { threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const config = useServerConfigs().get(threadRef.environmentId);
  const thread = useQuietThreadShell(threadRef);
  const project = useProject(
    thread ? { environmentId: threadRef.environmentId, projectId: thread.projectId } : null,
  );
  const cwd = thread?.worktreePath ?? project?.workspaceRoot ?? null;
  if (config !== undefined && config.environment.capabilities.gitGraph !== true) {
    return (
      <p className="p-4 text-center text-sm text-muted-foreground">
        {gt`Update this environment's T3 Code server to view the Git graph.`}
      </p>
    );
  }
  if (config === undefined || cwd === null) return null;
  return <GitGraphView key={cwd} threadRef={threadRef} cwd={cwd} />;
}
