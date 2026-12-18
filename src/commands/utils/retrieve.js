import { extractMessageContent } from "baileys";
import { getViewOnce } from "../../core/view-once.js";

const kinds = {
  imageMessage: (buffer, m) => ({ image: buffer, caption: m.caption }),
  videoMessage: (buffer, m) => ({ video: buffer, caption: m.caption }),
  audioMessage: (buffer, m) => ({
    audio: buffer,
    mimetype: m.mimetype,
    ptt: m.ptt,
  }),
};

export default {
  name: "viewonce",
  aliases: ["retrieve", "rv"],
  description: "Retrieve quoted view-once media",
  cooldown: 4,
  run: async ({ sock, reply, chat, message }) => {
    const info = extractMessageContent(message.message)?.extendedTextMessage
      ?.contextInfo;
    if (!info?.stanzaId) return reply("Quote a view-once message.");

    const saved = getViewOnce(info.stanzaId);
    if (!saved)
      return reply(
        "Not available. The bot must be running when the view-once is sent.",
      );
    if (!kinds[saved.type]) return reply("Unsupported media type.");

    await sock.sendMessage(chat, kinds[saved.type](saved.buffer, saved.media), {
      quoted: message,
    });
  },
};
