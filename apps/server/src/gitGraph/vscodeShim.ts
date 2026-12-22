// oxlint-disable effecttsgo/node-builtin-import -- Runs in a plain Node child process, outside the Effect runtime.
import type { GitGraphHostEvent } from "@t3tools/contracts";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import { parse as parseJsonc } from "jsonc-parser";

type Listener<T> = (value: T) => unknown;
type Emit = (event: GitGraphHostEvent) => void;
type Settings = Record<string, unknown>;

interface ContentProvider {
  readonly provideTextDocumentContent: (uri: ShimUri) => string | PromiseLike<string>;
}

const disposable = (dispose: () => void = () => {}) => ({ dispose });

class ShimEventEmitter<T> {
  readonly #listeners = new Set<Listener<T>>();
  readonly event = (listener: Listener<T>) => {
    this.#listeners.add(listener);
    return disposable(() => this.#listeners.delete(listener));
  };
  fire(value: T) {
    for (const listener of this.#listeners) listener(value);
  }
  dispose() {
    this.#listeners.clear();
  }
}

interface UriParts {
  readonly scheme: string;
  readonly path: string;
  readonly query: string;
}

export class ShimUri implements UriParts {
  readonly scheme: string;
  readonly path: string;
  readonly query: string;
  readonly #source: string | undefined;

  constructor(parts: UriParts, source?: string) {
    this.scheme = parts.scheme;
    this.path = parts.path;
    this.query = parts.query;
    this.#source = source;
  }
  static file(path: string) {
    return new ShimUri({ scheme: "file", path, query: "" });
  }
  static parse(value: string) {
    const url = new URL(value);
    return new ShimUri(
      { scheme: url.protocol.slice(0, -1), path: url.pathname, query: url.search.slice(1) },
      value,
    );
  }
  get fsPath() {
    return this.path;
  }
  with(change: Partial<UriParts>) {
    return new ShimUri({
      scheme: change.scheme ?? this.scheme,
      path: change.path ?? this.path,
      query: change.query ?? this.query,
    });
  }
  toString() {
    if (this.#source !== undefined) return this.#source;
    if (this.scheme === "file") return NodeURL.pathToFileURL(this.path).href;
    return `${this.scheme}:${this.path}${this.query ? `?${this.query}` : ""}`;
  }
}

/** Repository paths that change constantly and never affect the graph. */
const UNWATCHED_PATH = /(?:^|\/)(?:node_modules|target|\.git\/objects|\.git\/logs)(?:\/|$)|\.lock$/;

function gitDirectoriesOutside(root: string): ReadonlyArray<string> {
  try {
    const link = /^gitdir: (.+)$/m.exec(NodeFS.readFileSync(NodePath.join(root, ".git"), "utf8"));
    if (!link) return [];
    const gitDirectory = NodePath.resolve(root, link[1]!.trim());
    const common = NodeFS.readFileSync(NodePath.join(gitDirectory, "commondir"), "utf8").trim();
    return [gitDirectory, NodePath.resolve(gitDirectory, common)];
  } catch {
    return [];
  }
}

function createFileSystemWatcher(pattern: string) {
  const created = new ShimEventEmitter<ShimUri>();
  const changed = new ShimEventEmitter<ShimUri>();
  const deleted = new ShimEventEmitter<ShimUri>();
  const watchers: NodeFS.FSWatcher[] = [];

  const watch = (directory: string, reportedRoot: string, onlyGitState: boolean) => {
    try {
      const watcher = NodeFS.watch(directory, { recursive: true }, (kind, file) => {
        if (file === null) return;
        const relative = file.split(NodePath.sep).join("/");
        if (UNWATCHED_PATH.test(onlyGitState ? `.git/${relative}` : relative)) return;
        if (onlyGitState && !/^(?:HEAD|index|config|packed-refs|refs\/.*)$/.test(relative)) return;
        const uri = ShimUri.file(`${reportedRoot}/${relative}`);
        if (kind === "change" || onlyGitState) changed.fire(uri);
        else if (NodeFS.existsSync(NodePath.join(directory, file))) created.fire(uri);
        else deleted.fire(uri);
      });
      watcher.on("error", (error) => process.stderr.write(`Git Graph watcher: ${error.message}\n`));
      watchers.push(watcher);
    } catch (error) {
      process.stderr.write(`Git Graph cannot watch ${directory}: ${String(error)}\n`);
    }
  };

  if (pattern.endsWith("/**") && NodePath.isAbsolute(pattern)) {
    const root = pattern.slice(0, -"/**".length);
    watch(root, root, false);
    // A linked worktree keeps its refs in the main repository; report them where Git Graph looks.
    for (const directory of gitDirectoriesOutside(root)) watch(directory, `${root}/.git`, true);
  }
  return {
    onDidCreate: created.event,
    onDidChange: changed.event,
    onDidDelete: deleted.event,
    dispose: () => {
      for (const watcher of watchers) watcher.close();
    },
  };
}

function vscodeUserSettingsPath() {
  const home = NodeOS.homedir();
  // oxlint-disable-next-line t3code/no-global-process-runtime -- This child has no Effect runtime.
  switch (process.platform) {
    case "darwin":
      return NodePath.join(home, "Library/Application Support/Code/User/settings.json");
    case "win32":
      return NodePath.join(
        process.env.APPDATA ?? NodePath.join(home, "AppData/Roaming"),
        "Code/User/settings.json",
      );
    default:
      return NodePath.join(home, ".config/Code/User/settings.json");
  }
}

function readSettings(path: string): Settings {
  try {
    const value: unknown = parseJsonc(NodeFS.readFileSync(path, "utf8"));
    return typeof value === "object" && value !== null ? (value as Settings) : {};
  } catch {
    return {};
  }
}

/**
 * Settings that suit T3 Code's design better than the extension's defaults. They use the former
 * names, which the extension reads only when the current name is unset, so the user's settings win.
 */
const T3_CODE_SETTINGS: Settings = {
  "git-graph.dateFormat": "Relative",
  "git-graph.graphColours": [
    "#3b82f6",
    "#a855f7",
    "#10b981",
    "#f59e0b",
    "#ec4899",
    "#06b6d4",
    "#f97316",
    "#84cc16",
    "#6366f1",
    "#f43f5e",
    "#14b8a6",
    "#d946ef",
  ],
};

function configurationDefaults(extensionPath: string): Settings {
  const manifest = readSettings(NodePath.join(extensionPath, "package.json")) as {
    contributes?: { configuration?: { properties?: Record<string, { default?: unknown }> } };
  };
  return Object.fromEntries(
    Object.entries(manifest.contributes?.configuration?.properties ?? {}).flatMap(
      ([key, property]) => ("default" in property ? [[key, property.default]] : []),
    ),
  );
}

/** VS Code's Memento, kept in a JSON file. Updates re-read it, since every open graph shares it. */
export function createMemento(path: string) {
  let values = readSettings(path);
  return {
    get: (key: string, fallback?: unknown) => values[key] ?? fallback,
    update: async (key: string, value: unknown) => {
      values = { ...readSettings(path), [key]: value };
      NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true });
      const temporary = `${path}.${process.pid}.tmp`;
      NodeFS.writeFileSync(temporary, JSON.stringify(values));
      NodeFS.renameSync(temporary, path);
    },
  };
}

/** The part of the `vscode` module that Git Graph 1.30 uses. */
export function createVscodeShim(input: {
  readonly cwd: string;
  readonly extensionPath: string;
  readonly settingsPath: string;
  readonly emit: Emit;
}) {
  const { cwd, emit, extensionPath, settingsPath } = input;
  const defaults = configurationDefaults(extensionPath);
  const chosenSettings: Settings = {
    ...T3_CODE_SETTINGS,
    ...readSettings(vscodeUserSettingsPath()),
    ...readSettings(settingsPath),
  };
  const settings: Settings = { ...defaults, ...chosenSettings };
  const commands = new Map<string, (...args: unknown[]) => unknown>();
  const contentProviders = new Map<string, ContentProvider>();
  const webviewMessages = new ShimEventEmitter<unknown>();
  const prompts = new Map<string, (value: string | undefined) => void>();
  let nextPromptId = 0;

  const readDocument = async (uri: ShimUri) => {
    const provider = contentProviders.get(uri.scheme);
    if (provider) return await provider.provideTextDocumentContent(uri);
    return await NodeFS.promises.readFile(uri.fsPath, "utf8");
  };
  /** Git Graph keeps the real path in the query of the documents it provides. */
  const documentPath = (uri: ShimUri) => {
    if (uri.scheme === "file") return NodePath.relative(cwd, uri.fsPath);
    const data = JSON.parse(Buffer.from(uri.query, "base64").toString()) as { filePath: string };
    return data.filePath;
  };
  const prompt = (request: {
    readonly title: string;
    readonly placeholder: string;
    readonly value: string;
    readonly password: boolean;
  }) =>
    new Promise<string | undefined>((resolve) => {
      const id = String(nextPromptId++);
      prompts.set(id, resolve);
      emit({ type: "prompt", id, ...request });
    });

  const inlineMedia = (html: string) => {
    const media = (file: string) =>
      NodeFS.readFileSync(NodePath.join(extensionPath, "media", NodePath.basename(file)), "utf8");
    return html
      .replace(
        /<link rel="stylesheet" type="text\/css" href="([^"]+)">/,
        (_, href: string) => `<style>${media(href)}</style>`,
      )
      .replace(
        /<script nonce="([^"]+)" src="([^"]+)"><\/script>/,
        (_, nonce: string, source: string) =>
          `<script nonce="${nonce}">${media(source).replaceAll("</script", "<\\/script")}</script>`,
      );
  };

  const createWebviewPanel = () => {
    const disposed = new ShimEventEmitter<void>();
    let html = "";
    return {
      active: true,
      visible: true,
      iconPath: undefined as unknown,
      reveal: () => {},
      onDidDispose: disposed.event,
      onDidChangeViewState: new ShimEventEmitter<unknown>().event,
      dispose: () => disposed.fire(),
      webview: {
        cspSource: "'self'",
        asWebviewUri: (uri: ShimUri) => uri.toString(),
        onDidReceiveMessage: webviewMessages.event,
        postMessage: async (message: unknown) => {
          emit({ type: "message", message });
          return true;
        },
        get html() {
          return html;
        },
        set html(value: string) {
          html = value;
          emit({ type: "html", html: inlineMedia(value) });
        },
      },
    };
  };

  const createTerminal = (options: { readonly cwd: string }) => {
    let command: string | null = null;
    return {
      sendText: (text: string) => {
        command = text;
      },
      show: () => emit({ type: "terminal", cwd: options.cwd, command }),
      dispose: () => {},
    };
  };

  const hostCommands: Record<string, (...args: never[]) => unknown> = {
    setContext: () => undefined,
    "vscode.open": async (uri: ShimUri) => {
      if (uri.scheme === "file") {
        emit({ type: "openFile", path: NodePath.relative(cwd, uri.fsPath) });
        return;
      }
      emit({
        type: "document",
        title: uri.path,
        path: documentPath(uri),
        contents: await readDocument(uri),
      });
    },
    "vscode.diff": async (before: ShimUri, after: ShimUri, title: string) => {
      const [oldContents, newContents] = await Promise.all([
        readDocument(before),
        readDocument(after),
      ]);
      emit({
        type: "diff",
        title,
        oldPath: documentPath(before),
        path: documentPath(after),
        oldContents,
        newContents,
      });
    },
    "workbench.view.scm": () => emit({ type: "openChanges" }),
    "workbench.action.openSettings": () =>
      emit({
        type: "notice",
        level: "info",
        text: `Git Graph uses the "git-graph.*" settings from VS Code. Overrides go in ${settingsPath}.`,
      }),
  };

  const vscode = {
    version: "1.95.0",
    Uri: ShimUri,
    EventEmitter: ShimEventEmitter,
    ViewColumn: {
      Active: -1,
      Beside: -2,
      One: 1,
      Two: 2,
      Three: 3,
      Four: 4,
      Five: 5,
      Six: 6,
      Seven: 7,
      Eight: 8,
      Nine: 9,
    },
    StatusBarAlignment: { Left: 1, Right: 2 },
    env: {
      // Git Graph reads this id as VS Code's development host and then skips its usage reports.
      sessionId: "someValue.sessionId",
      clipboard: { writeText: async (text: string) => emit({ type: "copy", text }) },
      openExternal: async (uri: ShimUri) => {
        emit({ type: "openExternal", url: uri.toString() });
        return true;
      },
    },
    commands: {
      registerCommand: (name: string, run: (...args: unknown[]) => unknown) => {
        commands.set(name, run);
        return disposable(() => commands.delete(name));
      },
      executeCommand: async (name: string, ...args: unknown[]) => {
        const run =
          commands.get(name) ??
          (hostCommands[name] as ((...args: unknown[]) => unknown) | undefined);
        if (!run) throw new Error(`Command ${name} is not available in T3 Code.`);
        return await run(...args);
      },
    },
    workspace: {
      workspaceFolders: [{ uri: ShimUri.file(cwd), name: NodePath.basename(cwd), index: 0 }],
      getConfiguration: (section: string) => ({
        get: (key: string, fallback?: unknown) => settings[`${section}.${key}`] ?? fallback,
        inspect: (key: string) => {
          const name = `${section}.${key}`;
          return {
            key: name,
            defaultValue: defaults[name],
            globalValue: chosenSettings[name],
          };
        },
      }),
      createFileSystemWatcher,
      registerTextDocumentContentProvider: (scheme: string, provider: ContentProvider) => {
        contentProviders.set(scheme, provider);
        return disposable(() => contentProviders.delete(scheme));
      },
      onDidChangeConfiguration: () => disposable(),
      onDidChangeWorkspaceFolders: () => disposable(),
      onDidCloseTextDocument: () => disposable(),
    },
    window: {
      activeTextEditor: undefined,
      createWebviewPanel,
      createTerminal,
      createOutputChannel: () => ({
        appendLine: (line: string) => process.stderr.write(`${line}\n`),
        dispose: () => {},
      }),
      createStatusBarItem: () => ({ show: () => {}, hide: () => {}, dispose: () => {} }),
      showInformationMessage: async (text: string) => {
        emit({ type: "notice", level: "info", text });
      },
      showErrorMessage: async (text: string) => {
        emit({ type: "notice", level: "error", text });
      },
      showInputBox: (options: {
        readonly prompt?: string;
        readonly placeHolder?: string;
        readonly password?: boolean;
      }) =>
        prompt({
          title: options.prompt ?? "Git Graph",
          placeholder: options.placeHolder ?? "",
          value: "",
          password: options.password === true,
        }),
      showSaveDialog: async (options: { readonly defaultUri: ShimUri }) => {
        const path = await prompt({
          title: "Save archive as (.zip or .tar)",
          placeholder: "",
          value: `${options.defaultUri.fsPath}.zip`,
          password: false,
        });
        return path ? ShimUri.file(NodePath.resolve(cwd, path)) : undefined;
      },
      showQuickPick: async () => undefined,
      showOpenDialog: async () => undefined,
    },
  };

  return {
    vscode,
    receiveWebviewMessage: (message: unknown) => webviewMessages.fire(message),
    answerPrompt: (id: string, value: string | null) => {
      prompts.get(id)?.(value ?? undefined);
      prompts.delete(id);
    },
  };
}
