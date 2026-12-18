import { yt } from "../../core/yt.js";
import { tmpdir } from "node:os";
import { unlink } from "node:fs/promises";

export default {
  name: "youtubevideo",
  aliases: ["ytvideo", "ytv"],
  description: "Download YouTube video via URL",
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
        return reply("Video duration exceeds 10 minutes.");
      }

      await sock.sendMessage(
        chat,
        {
          image: { url: info.thumbnails[0].url },
          caption: `*Title:* ${info.title}\n*Duration:* ${Math.floor(info.durationSec/60)}:${info.durationSec%60} min\n*Author:* ${info.author}`,
        },
        { quoted: message },
      );

      const video = await yt.download(info, {
        type: "video",
        videoFormat: "mp4",
        outputDir: tmpdir(),
        overwrite: true,
      });

      path = video.path;

      await sock.sendMessage(
        chat,
        { video: { url: path } },
        { quoted: message },
      );
    } catch (error) {
      await reply("Failed to download video.");
    } finally {
      if (path) await unlink(path).catch(() => {});
    }
  },
};
