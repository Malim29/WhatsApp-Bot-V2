import config from "../../config.js";

export default {
  name: "help",
  aliases: ["h"],
  description: "List commands",
  cooldown: 10,
  run: ({ commands, reply }) => {
    /** add help message generation logic here with commands and aliases with descriptions */
    const helpMessage = [...new Set(commands.values())]
      .map((cmd) => {
        const aliases = cmd.aliases
          ? ` (aliases: ${cmd.aliases.join(", ")})`
          : "";
        return `*${config.prefix}${cmd.name}*${aliases} - ${cmd.description}`;
      })
      .join("\n");

    reply(`Here are the available commands:\n\n${helpMessage}`);
  },
};
