import { createFileRoute } from "@tanstack/react-router";

import { actionsSearchFromUrl } from "../components/githubActions/actionsSearch.logic";
import { GitHubActionsPage } from "../components/githubActions/GitHubActionsPage";

export const Route = createFileRoute("/_chat/actions")({
  validateSearch: actionsSearchFromUrl,
  component: GitHubActionsPage,
});
