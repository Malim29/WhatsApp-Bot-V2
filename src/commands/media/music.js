import { yt } from "../../core/yt.js";
import { tmpdir } from "node:os";
import { unlink } from "node:fs/promises";
import yts from "yt-search";

export default {
  name: "music",
  aliases: ["m", "song"],
  description: "Download YouTube audio via search query",
  cooldown: 4,
  run: async ({ sock, args, reply, chat, message }) => {
    const query = args.join(" ");
    if (!query) return reply("Provide a music name.");
    const searchResult = await yts(`${query}`);
    const video = searchResult.videos[0];
    if (!video) return reply("No results.");
    let path;
    try {
      const info = await yt.getInfo(video.url);
      if (info.durationSec > 600) {
        return reply("Music duration exceeds 10 minutes.");
      }

      await sock.sendMessage(
        chat,
        {
          image: { url: info.thumbnails[0].url },
          caption: `*Title:* ${info.title}\n*Duration:* ${Math.floor(info.durationSec / 60)}:${info.durationSec % 60} min\n*Views:* ${video.views}\n*Author:* ${info.author}`,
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
        {
          audio: { url: path },
        },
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
