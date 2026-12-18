import config from "../config.js";
import { jidNormalizedUser } from "baileys";
import { phoneOf, userId } from "../core/access.js";
import { logMessage } from "../core/message-log.js";
import { parseMessage } from "../core/message.js";
import { cacheViewOnce } from "../core/view-once.js";

export function createMessageHandler({ commands, db }) {
  const { users, allow, ban } = db.data;

  return async (sock, message, { live, getGroup }) => {
    const parsed = parseMessage(message);
    await logMessage(parsed, getGroup);

    const { chat, sender, fromMe, kind, text } = parsed;
    if (!live || kind === "system" || ban[chat]) return;

    // View-once media is only cached in chats that were granted access.
    if (allow[chat]) cacheViewOnce(sock, message).catch(() => {});
    if (!text?.startsWith(config.prefix)) return;

    const [name, ...args] = text
      .slice(config.prefix.length)
      .trim()
      .split(/\s+/);
    const command = commands.get(name.toLowerCase());
    if (!command) return;

    // Default deny: only owners, allowed chats or allowed users get through. Bans win.
    const preId = fromMe ? jidNormalizedUser(sock.user.id) : sender;
    const id = await userId(
      sock,
      preId.includes("@lid")
        ? preId
        : await sock.signalRepository.lidMapping.getLIDForPN(preId),
    );
    const owner =
      fromMe || config.owners.has(parsed.number ?? (await phoneOf(sock, id)));
    if (!owner && (ban[id] || !(allow[chat] || allow[id]))) return;
    if (command.owner && !owner) return;

    const user = (users[id] ??= { uses: 0, lastUsed: 0 });
    if (Date.now() - user.lastUsed < (command.cooldown ?? 10) * 1000) return;
    user.lastUsed = Date.now();
    user.uses += 1;
    db.save();

    const reply = (body) =>
      sock.sendMessage(chat, { text: body }, { quoted: message });
    if (!command.quiet) await reply("Please wait a meowment...");

    await command.run({
      sock,
      message,
      parsed,
      args,
      chat,
      sender,
      user,
      owner,
      db,
      commands,
      reply,
    });
  };
}
