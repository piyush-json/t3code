import { runGitGraphHost } from "./gitGraph/gitGraphHost.ts";

const [cwd, dataDirectory] = process.argv.slice(2);
await runGitGraphHost(cwd, dataDirectory);
