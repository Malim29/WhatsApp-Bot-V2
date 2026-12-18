import { stripVTControlCharacters, styleText } from "node:util";
import { proto } from "baileys";

const colors = {
  system: "gray",
  bot: "magenta",
  private: "green",
  group: "cyan",
  owner: "yellow",
};

const clean = (value, maxLength = 80) => {
  const line = stripVTControlCharacters(String(value ?? ""))
    .replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069]+/gu, " ")
    .trim();

  return line.length > maxLength ? `${line.slice(0, maxLength - 1)}…` : line;
};

export async function logMessage(message, getGroup) {
  const { chat, fromMe, isGroup, kind, type, stub, name, text, number } =
    message;

  const category = colors[kind] ? kind : "system";
  const phone = number ? `+${clean(number)}` : undefined;

  const person = [name && clean(name), phone && `(${phone})`]
    .filter(Boolean)
    .join(" ");

  let place = "";

  if (isGroup) {
    try {
      const group = await getGroup(chat);
      place = `in ${clean(group?.subject || chat)}`;
    } catch {
      place = `in ${clean(chat)}`;
    }
  } else if (fromMe) {
    place = `to ${phone ?? clean(chat)}`;
  } else if (category === "system" && !number) {
    place = `in ${clean(chat)}`;
  }

  const stubName = proto.WebMessageInfo.StubType?.[stub];

  const body = text
    ? clean(text)
    : `[${stubName ?? type?.replace(/Message$/, "") ?? "empty"}]`;

  const output = [
    styleText(["bold", colors[category]], category.toUpperCase().padEnd(7)),
    styleText("bold", fromMe ? "You" : person || "unknown"),
    place && styleText("yellow", place),
    styleText("gray", ">"),
    body,
  ]
    .filter(Boolean)
    .join(" ");

  console.log(output);
}
