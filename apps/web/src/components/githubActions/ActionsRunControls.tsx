import { AuthSourceControlWriteScope, type GitHubActionsControlRunInput } from "@t3tools/contracts";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { msg, T, useGT, useMessages } from "gt-react";
import { ChevronDownIcon, CircleStopIcon, RotateCwIcon } from "lucide-react";
import { useState } from "react";

import { requestConfirmDialog } from "~/confirmDialog";
import { githubActionsEnvironment, githubActionsErrorText } from "~/state/githubActions";
import { useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { toastManager } from "../ui/toast";
import { actionStatus, type ActionsRunRow, isActionActive } from "./githubActions.logic";

type RunAction = GitHubActionsControlRunInput["action"];

const FAILURE_TITLES: Record<RunAction, string> = {
  rerun: msg("Could not re-run the jobs"),
  "rerun-failed": msg("Could not re-run the failed jobs"),
  cancel: msg("Could not cancel the run"),
};

export function ActionsRunControls({
  row,
  onControlled,
}: {
  row: ActionsRunRow;
  onControlled: () => void;
}) {
  const gt = useGT();
  const resolve = useMessages();
  const { run, repository } = row;
  const allowed = useEnvironmentScope(repository.environmentId, AuthSourceControlWriteScope);
  const control = useAtomCommand(githubActionsEnvironment.controlRun, { reportFailure: false });
  const [sending, setSending] = useState(false);
  if (!allowed) return null;

  const send = async (action: RunAction) => {
    const name = `${run.name} #${run.number}`;
    const question =
      action === "cancel"
        ? gt`Cancel ${{ name }} on GitHub?`
        : action === "rerun"
          ? gt`Re-run every job of ${{ name }} on GitHub?`
          : gt`Re-run the failed jobs of ${{ name }} on GitHub?`;
    if ((await requestConfirmDialog(question)) !== true) return;
    setSending(true);
    const result = await control({
      environmentId: repository.environmentId,
      input: {
        projectId: repository.projectId,
        repositoryKey: repository.repositoryKey,
        runId: run.id,
        action,
      },
    });
    setSending(false);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: resolve(FAILURE_TITLES[action]),
        description: githubActionsErrorText(squashAtomCommandFailure(result), null, resolve),
      });
      return;
    }
    onControlled();
  };

  if (isActionActive(run)) {
    return (
      <Button size="xs" variant="outline" disabled={sending} onClick={() => void send("cancel")}>
        <CircleStopIcon />
        <T>Cancel run</T>
      </Button>
    );
  }
  const status = actionStatus(run);
  if (status !== "failure" && status !== "cancelled") {
    return (
      <Button size="xs" variant="outline" disabled={sending} onClick={() => void send("rerun")}>
        <RotateCwIcon />
        <T>Re-run all jobs</T>
      </Button>
    );
  }
  return (
    <Menu>
      <MenuTrigger render={<Button size="xs" variant="outline" disabled={sending} />}>
        <RotateCwIcon />
        <T>Re-run failed jobs</T>
        <ChevronDownIcon aria-hidden className="size-3 text-muted-foreground/70" />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuItem onClick={() => void send("rerun-failed")}>
          <T>Re-run failed jobs</T>
        </MenuItem>
        <MenuItem onClick={() => void send("rerun")}>
          <T>Re-run all jobs</T>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
