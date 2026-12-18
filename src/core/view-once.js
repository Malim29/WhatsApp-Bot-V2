import { downloadMediaMessage, extractMessageContent, getContentType } from "baileys";

const MAX_BYTES = 10 * 1024 * 1024; // per item
const BUDGET = 64 * 1024 * 1024; // total held in RAM
const cache = new Map();
let used = 0;

export async function cacheViewOnce(sock, message) {
  const content = extractMessageContent(message.message);
  const type = getContentType(content);
  const media = content?.[type];
  if (!media?.viewOnce || Number(media.fileLength) > MAX_BYTES) return;

  const buffer = await downloadMediaMessage(message, "buffer", {}, {
    logger: sock.logger,
    reuploadRequest: sock.updateMediaMessage,
  });

  cache.set(message.key.id, { type, media, buffer });
  used += buffer.length;

  // Evict oldest first until the cache fits the budget again.
  for (const [id, item] of cache) {
    if (used <= BUDGET) break;
    used -= item.buffer.length;
    cache.delete(id);
  }
}

export const getViewOnce = (id) => cache.get(id);
