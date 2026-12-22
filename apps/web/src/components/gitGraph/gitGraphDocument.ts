import { GIT_GRAPH_STYLES } from "./gitGraphStyles";
import type { GitGraphTheme } from "./gitGraphTheme";

/** Messages from the page's VS Code API stand-in, which `gitGraphDocument` installs. */
export type GitGraphFrameMessage =
  | { readonly t3GitGraph: "message"; readonly message: unknown }
  | { readonly t3GitGraph: "state"; readonly state: unknown }
  | { readonly t3GitGraph: "link"; readonly url: string };

export const isGitGraphFrameMessage = (value: unknown): value is GitGraphFrameMessage =>
  typeof value === "object" && value !== null && "t3GitGraph" in value;

/** Inline scripts end at `</script`, even inside a string. */
const scriptJson = (value: unknown) =>
  JSON.stringify(value ?? null)
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");

/** Source text, not a function: a bundler may rewrite a function to use helpers the page lacks. */
const INSTALL_VS_CODE_API = `(function (state, theme) {
  function post(message) { window.parent.postMessage(message, "*"); }
  function applyTheme() {
    var root = document.documentElement;
    root.style.colorScheme = theme.appearance;
    Object.keys(theme.variables).forEach(function (name) {
      root.style.setProperty(name, theme.variables[name]);
    });
    if (!document.body) return;
    document.body.classList.toggle("vscode-dark", theme.appearance === "dark");
    document.body.classList.toggle("vscode-light", theme.appearance === "light");
  }
  applyTheme();
  document.addEventListener("DOMContentLoaded", applyTheme);
  window.addEventListener("message", function (event) {
    if (event.source !== window.parent || !event.data || !event.data.t3GitGraphTheme) return;
    event.stopImmediatePropagation();
    theme = event.data.t3GitGraphTheme;
    applyTheme();
  });
  document.addEventListener("click", function (event) {
    var link = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    if (!link || !/^(https?|mailto):/.test(link.href)) return;
    event.preventDefault();
    post({ t3GitGraph: "link", url: link.href });
  });
  var api = {
    getState: function () { return state; },
    setState: function (next) { state = next; post({ t3GitGraph: "state", state: next }); },
    postMessage: function (message) { post({ t3GitGraph: "message", message: message }); },
  };
  window.acquireVsCodeApi = function () { return api; };
})`;

/** Adds the VS Code API and theme to the extension's page, under that page's own script nonce. */
export function gitGraphDocument(html: string, state: unknown, theme: GitGraphTheme): string {
  const nonce = /'nonce-([A-Za-z0-9+/=_-]+)'/.exec(html)?.[1] ?? "";
  const bootstrap = `<script nonce="${nonce}">${INSTALL_VS_CODE_API}(${scriptJson(state)}, ${scriptJson(theme)});</script>`;
  return html
    .replace(/<head>/i, (head) => `${head}${bootstrap}`)
    .replace(/<\/head>/i, (head) => `<style>${GIT_GRAPH_STYLES}</style>${head}`);
}
