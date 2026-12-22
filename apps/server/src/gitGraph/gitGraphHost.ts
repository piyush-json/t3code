// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- Runs in a plain Node child process, outside the Effect runtime.
import { GitGraphClientMessage, type GitGraphHostEvent } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import * as NodeReadline from "node:readline";

import { ensureGitGraphExtension } from "./gitGraphExtension.ts";
import { createMemento, createVscodeShim } from "./vscodeShim.ts";

const decodeClientMessage = Schema.decodeUnknownSync(Schema.fromJsonString(GitGraphClientMessage));

type ModuleLoader = (request: string, ...rest: unknown[]) => unknown;

/** Runs the Git Graph extension for one repository, speaking JSON lines on stdin and stdout. */
export async function runGitGraphHost(
  cwd: string | undefined,
  dataDirectory: string | undefined,
): Promise<void> {
  if (!cwd || !dataDirectory) throw new Error("Git Graph needs a workspace and a data directory.");
  const write = process.stdout.write.bind(process.stdout);
  const emit = (event: GitGraphHostEvent) => {
    write(`${JSON.stringify(event)}\n`);
  };
  // Stdout carries the protocol.
  console.log = console.error;
  console.info = console.error;
  // One failed Git Graph action must not end the whole view.
  process.on("unhandledRejection", (reason) => console.error("Git Graph:", reason));

  const input = NodeReadline.createInterface({ input: process.stdin });
  input.on("close", () => process.exit(0));

  try {
    const extensionPath = await ensureGitGraphExtension(dataDirectory, () =>
      emit({ type: "installing" }),
    );
    const root = NodeFS.realpathSync(cwd);
    const workspaceKey = NodeCrypto.createHash("sha256").update(root).digest("hex").slice(0, 16);
    const shim = createVscodeShim({
      cwd: root,
      extensionPath,
      settingsPath: NodePath.join(dataDirectory, "settings.json"),
      emit,
    });

    // The module namespace is read-only; CommonJS exposes the loader itself.
    const loader = NodeModule.createRequire(import.meta.url)("node:module") as {
      _load: ModuleLoader;
    };
    const load = loader._load;
    loader._load = function (request, ...rest) {
      return request === "vscode" ? shim.vscode : load.call(this, request, ...rest);
    };
    input.on("line", (line) => {
      const message = decodeClientMessage(line);
      if (message.type === "webview") shim.receiveWebviewMessage(message.message);
      else shim.answerPrompt(message.id, message.value);
    });

    const globalStoragePath = NodePath.join(dataDirectory, "storage");
    NodeFS.mkdirSync(globalStoragePath, { recursive: true });
    const extension = NodeModule.createRequire(NodePath.join(extensionPath, "package.json"))(
      "./out/extension.js",
    ) as { activate: (context: unknown) => Promise<void> };
    await extension.activate({
      extensionPath,
      subscriptions: [],
      globalStoragePath,
      globalState: createMemento(NodePath.join(dataDirectory, "state.json")),
      workspaceState: createMemento(
        NodePath.join(dataDirectory, "workspaces", `${workspaceKey}.json`),
      ),
    });
    await shim.vscode.commands.executeCommand("git-graph.view");
  } catch (error) {
    emit({ type: "failed", detail: error instanceof Error ? error.message : String(error) });
    process.exitCode = 1;
    input.close();
  }
}
