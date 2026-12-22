// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-fetch -- Runs in a plain Node child process, outside the Effect runtime.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeStreamPromises from "node:stream/promises";

import * as Yauzl from "yauzl";

/**
 * Git Graph's licence forbids publishing derivative works, so the unmodified release is downloaded
 * on first use. Nothing from it is part of this repository.
 */
const GIT_GRAPH_VERSION = "1.30.0";
const GIT_GRAPH_SHA256 = "a6baa3d5b6231035431d6338286e4de7e25ee214b58edee1c7e2c9423bdb552f";
const GIT_GRAPH_URL = `https://open-vsx.org/api/mhutchie/git-graph/${GIT_GRAPH_VERSION}/file/mhutchie.git-graph-${GIT_GRAPH_VERSION}.vsix`;
const PACKAGE_PREFIX = "extension/";

function extractExtension(archive: Buffer, destination: string): Promise<void> {
  return new Promise((resolve, reject) => {
    Yauzl.fromBuffer(
      archive,
      { lazyEntries: true, validateEntrySizes: true, strictFileNames: true },
      (openError, zip) => {
        if (openError || !zip) {
          reject(openError ?? new Error("Could not open the Git Graph package."));
          return;
        }
        zip.on("error", reject);
        zip.on("end", () => resolve());
        zip.on("entry", (entry: Yauzl.Entry) => {
          if (!entry.fileName.startsWith(PACKAGE_PREFIX) || entry.fileName.endsWith("/")) {
            zip.readEntry();
            return;
          }
          const target = NodePath.join(destination, entry.fileName.slice(PACKAGE_PREFIX.length));
          zip.openReadStream(entry, (readError, stream) => {
            if (readError || !stream) {
              reject(readError ?? new Error(`Could not read ${entry.fileName}.`));
              return;
            }
            NodeFSP.mkdir(NodePath.dirname(target), { recursive: true })
              .then(() => NodeStreamPromises.pipeline(stream, NodeFS.createWriteStream(target)))
              .then(() => zip.readEntry(), reject);
          });
        });
        zip.readEntry();
      },
    );
  });
}

/** Returns the directory of the installed extension, downloading and verifying it when missing. */
export async function ensureGitGraphExtension(
  dataDirectory: string,
  onDownload: () => void,
): Promise<string> {
  const installed = NodePath.join(dataDirectory, `extension-${GIT_GRAPH_VERSION}`);
  if (NodeFS.existsSync(NodePath.join(installed, "package.json"))) return installed;

  onDownload();
  const response = await fetch(GIT_GRAPH_URL, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Open VSX answered ${response.status} for Git Graph.`);
  const archive = Buffer.from(await response.arrayBuffer());
  const digest = NodeCrypto.createHash("sha256").update(archive).digest("hex");
  if (digest !== GIT_GRAPH_SHA256) {
    throw new Error("The downloaded Git Graph package does not match its expected checksum.");
  }

  await NodeFSP.mkdir(dataDirectory, { recursive: true });
  const staging = await NodeFSP.mkdtemp(NodePath.join(dataDirectory, "download-"));
  try {
    await extractExtension(archive, staging);
    await NodeFSP.rename(staging, installed).catch((error: unknown) => {
      // Another window can finish the same install first.
      if (!NodeFS.existsSync(NodePath.join(installed, "package.json"))) throw error;
    });
  } finally {
    await NodeFSP.rm(staging, { recursive: true, force: true });
  }
  return installed;
}
