/** Colours the extension and `gitGraphStyles` read, by the T3 Code colour that fills the same role. */
const THEME_COLORS = {
  "--t3-accent": "var(--accent)",
  "--t3-border": "var(--border)",
  "--t3-input": "var(--input)",
  "--t3-muted-foreground": "var(--muted-foreground)",
  "--t3-primary": "var(--primary)",
  "--t3-primary-foreground": "var(--primary-foreground)",
  "--t3-shadow": "light-dark(rgb(0 0 0 / 55%), rgb(0 0 0 / 80%))",
  "--t3-surface": "color-mix(in srgb, var(--accent) 35%, var(--background))",
  "--vscode-editor-background": "var(--background)",
  "--vscode-editor-foreground": "var(--foreground)",
  "--vscode-editor-findMatchHighlightBackground": "rgb(234 92 0 / 33%)",
  "--vscode-editorSuggestWidget-foreground": "var(--popover-foreground)",
  "--vscode-editorWidget-background": "var(--popover)",
  "--vscode-focusBorder": "var(--ring)",
  "--vscode-gitDecoration-addedResourceForeground": "light-dark(#587c0c, #81b88b)",
  "--vscode-gitDecoration-deletedResourceForeground": "light-dark(#ad0707, #c74e39)",
  "--vscode-gitDecoration-modifiedResourceForeground": "light-dark(#895503, #e2c08d)",
  "--vscode-input-background": "color-mix(in srgb, var(--popover) 94%, var(--popover-foreground))",
  "--vscode-input-foreground": "var(--foreground)",
  "--vscode-input-placeholderForeground": "var(--muted-foreground)",
  "--vscode-inputOption-activeBackground": "color-mix(in srgb, var(--primary) 40%, transparent)",
  "--vscode-inputOption-activeBorder": "var(--primary)",
  "--vscode-inputValidation-errorBackground": "light-dark(#f2dede, #5a1d1d)",
  "--vscode-inputValidation-errorBorder": "#be1100",
  "--vscode-menu-background": "var(--popover)",
  "--vscode-menu-border": "var(--border)",
  "--vscode-menu-foreground": "var(--popover-foreground)",
  "--vscode-menu-selectionBackground": "var(--accent)",
  "--vscode-menu-selectionForeground": "var(--accent-foreground)",
  "--vscode-menu-separatorBackground": "var(--border)",
  "--vscode-scrollbar-shadow": "light-dark(#dddddd, #000000)",
  "--vscode-textLink-activeForeground": "light-dark(#006ab1, #4daafc)",
  "--vscode-textLink-foreground": "light-dark(#006ab1, #3794ff)",
  "--vscode-widget-shadow": "light-dark(rgb(0 0 0 / 16%), rgb(0 0 0 / 60%))",
} as const;

export interface GitGraphTheme {
  readonly appearance: "light" | "dark";
  readonly variables: Readonly<Record<string, string>>;
}

/** The extension parses only hex and rgb() colours, so each one is resolved by painting it. */
export function readGitGraphTheme(appearance: "light" | "dark"): GitGraphTheme {
  const probe = document.createElement("span");
  probe.style.display = "none";
  probe.style.colorScheme = appearance;
  document.body.append(probe);
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const variables: Record<string, string> = {};
  try {
    for (const [name, value] of Object.entries(THEME_COLORS)) {
      probe.style.color = value;
      const color = getComputedStyle(probe).color;
      if (!context) {
        variables[name] = color;
        continue;
      }
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
      variables[name] = `rgba(${red}, ${green}, ${blue}, ${((alpha ?? 255) / 255).toFixed(3)})`;
    }
    probe.style.fontFamily = "var(--font-sans)";
    variables["--vscode-font-family"] = getComputedStyle(probe).fontFamily;
    probe.style.fontFamily = "var(--font-mono)";
    variables["--vscode-editor-font-family"] = getComputedStyle(probe).fontFamily;
  } finally {
    probe.remove();
  }
  variables["--vscode-font-size"] = "13px";
  return { appearance, variables };
}
