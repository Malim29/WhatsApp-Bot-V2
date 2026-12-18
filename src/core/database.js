import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

// users: usage stats. allow/ban: { [jid]: 1 } for users (LID) and groups (@g.us).
export async function openDatabase(file) {
  await mkdir(dirname(file), { recursive: true });

  // A missing file starts empty; a corrupt one throws instead of being overwritten.
  const data = await readFile(file, "utf8").then(JSON.parse, (error) => {
    if (error.code === "ENOENT") return {};
    throw error;
  });
  data.users ??= {};
  data.allow ??= {};
  data.ban ??= {};

  let timer;
  let queue = Promise.resolve();

  // Writes run one at a time and replace the file atomically.
  const flush = () => {
    clearTimeout(timer);
    timer = null;
    queue = queue
      .catch(() => {})
      .then(async () => {
        await writeFile(`${file}.tmp`, JSON.stringify(data));
        await rename(`${file}.tmp`, file);
      });
    return queue;
  };

  // Coalesces bursts of changes into one write.
  const save = () => {
    timer ??= setTimeout(flush, 1500).unref();
  };

  return { data, save, flush };
}
