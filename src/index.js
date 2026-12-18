import config from "./config.js";
import { createClient } from "./core/client.js";
import { loadCommands } from "./core/commands.js";
import { openDatabase } from "./core/database.js";
import logger from "./core/logger.js";
import { shutdown } from "./core/voice.js";
import { createMessageHandler } from "./handlers/message.js";

const db = await openDatabase(config.dbFile);
const commands = await loadCommands();

let stopping = false;
const stop = async (code = 0) => {
  if (stopping) return;
  stopping = true;
  await shutdown();
  await sock.destroy();
  await db.flush();
  process.exit(code);
};

const sock = await createClient({
  onMessage: createMessageHandler({ commands, db }),
  onStop: stop,
});

process.on("unhandledRejection", (error) =>
  logger.error({ err: error }, "unhandled rejection"),
);
process.once("SIGINT", () => stop());
process.once("SIGTERM", () => stop());

// Permanent failures are reported by the reconnect policy.
sock.connect().catch((error) => logger.debug({ err: error }, "connect ended"));
