import type { GitGraphHostEvent } from "@t3tools/contracts";
import { T } from "gt-react";
import { useState } from "react";

import { Button } from "../ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";

export type GitGraphPromptRequest = Extract<GitGraphHostEvent, { type: "prompt" }>;

/** Git credentials and archive destinations, which VS Code asks for in its own input box. */
export function GitGraphPrompt(props: {
  request: GitGraphPromptRequest;
  onAnswer: (value: string | null) => void;
}) {
  const { request, onAnswer } = props;
  const [value, setValue] = useState(request.value);
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onAnswer(null))}>
      <DialogPopup>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onAnswer(value);
          }}
        >
          <DialogHeader>
            <DialogTitle>{request.title}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <Input
              autoFocus
              aria-label={request.placeholder || request.title}
              placeholder={request.placeholder}
              type={request.password ? "password" : "text"}
              autoComplete="off"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onAnswer(null)}>
              <T>Cancel</T>
            </Button>
            <Button type="submit">
              <T>Continue</T>
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
