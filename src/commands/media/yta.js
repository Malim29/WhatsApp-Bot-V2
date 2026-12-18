import { yt } from "../../core/yt.js";
import { tmpdir } from "node:os";
import { unlink } from "node:fs/promises";

export default {
  name: "youtubeaudio",
  aliases: ["ytaudio", "yta"],
  description: "Download YouTube audio via URL",
  cooldown: 4,
  run: async ({ sock, args, reply, chat, message }) => {
    const url = args[0];

    if (!url) return reply("Provide a YouTube URL.");
    if (!/^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\//i.test(url))
      return reply("Invalid YouTube URL.");
    let path;

    try {
      const info = await yt.getInfo(url);
      if (info.durationSec > 600) {
        return reply("Audio duration exceeds 10 minutes.");
      }
      await sock.sendMessage(
        chat,
        {
          image: { url: info.thumbnails[0].url },
          caption: `*Title:* ${info.title}\n*Duration:* ${Math.floor(info.durationSec / 60)}:${info.durationSec % 60} min\n*Author:* ${info.author}\n*Link:* ${info.url}`,
        },
        { quoted: message },
      );
      const audio = await yt.download(info, {
        type: "audio",
        audioFormat: "opus",
        outputDir: tmpdir(),
        overwrite: true,
      });

      path = audio.path;

      await sock.sendMessage(
        chat,
        { audio: { url: path } },
        { quoted: message },
      );
    } catch (error) {
      console.error(error);
      await reply("Failed to download audio.");
    } finally {
      if (path) await unlink(path).catch(() => {});
    }
  },
};
