import type { GitGraphHostEvent } from "@t3tools/contracts";
import { parseDiffFromFile } from "@pierre/diffs";
import { File, FileDiff } from "@pierre/diffs/react";
import { useGT } from "gt-react";
import { ArrowLeftIcon, Columns2Icon, Rows2Icon } from "lucide-react";
import { useState } from "react";

import { useRenderedAppearance } from "~/hooks/useTheme";
import { useDiffThemeName } from "~/lib/diffRendering";
import { PREFERRED_HIGHLIGHTER } from "~/lib/syntaxHighlighting";
import { Button } from "../ui/button";

export type GitGraphFile = Extract<GitGraphHostEvent, { type: "diff" | "document" }>;

/** Keys go to the graph's frame until the window itself takes focus back. */
const takeFocusFromFrame = (button: HTMLButtonElement | null) => {
  if (button === null) return;
  window.focus();
  button.focus();
};

/** What VS Code opens as a diff or read-only editor tab. */
export function GitGraphFileView(props: {
  file: GitGraphFile;
  wide: boolean;
  onClose: () => void;
}) {
  const { file, onClose } = props;
  const gt = useGT();
  const appearance = useRenderedAppearance();
  const theme = useDiffThemeName(appearance);
  const [split, setSplit] = useState(props.wide);
  const back = gt`Back`;
  const layout = split ? gt`Unified diff` : gt`Split diff`;
  const options = {
    theme,
    themeType: appearance,
    overflow: "scroll" as const,
    disableFileHeader: true,
    preferredHighlighter: PREFERRED_HIGHLIGHTER,
  };
  return (
    <div
      className="absolute inset-0 z-10 flex min-h-0 flex-col bg-background"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onClose();
      }}
    >
      <header className="flex items-center gap-2 border-b border-border px-2 py-1 text-xs">
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={back}
          ref={takeFocusFromFrame}
          onClick={onClose}
        >
          <ArrowLeftIcon />
        </Button>
        <span className="min-w-0 flex-1 truncate">{file.title}</span>
        {file.type === "diff" ? (
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={layout}
            onClick={() => setSplit(!split)}
          >
            {split ? <Rows2Icon /> : <Columns2Icon />}
          </Button>
        ) : null}
      </header>
      <div className="min-h-0 flex-1 overflow-auto">
        {file.type === "diff" ? (
          <FileDiff
            fileDiff={parseDiffFromFile(
              { name: file.oldPath, contents: file.oldContents },
              { name: file.path, contents: file.newContents },
            )}
            options={{ ...options, diffStyle: split ? "split" : "unified" }}
          />
        ) : (
          <File file={{ name: file.path, contents: file.contents }} options={options} />
        )}
      </div>
    </div>
  );
}
