import { msg } from "gt-i18n";

export const OPTIONAL_NAVIGATION_ENTRIES = ["pullRequests", "issues", "actions", "usage"] as const;

export const NAVIGATION_ENTRY_LABELS = {
  pullRequests: msg("Pull requests"),
  issues: msg({ context: "sidebar link to the list of issues" })`Issues`,
  actions: msg({ context: "sidebar link to the list of GitHub Actions runs" })`Actions`,
  usage: msg("Usage"),
};
