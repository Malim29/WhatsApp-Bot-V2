import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isJidGroup } from "baileys";
import ffmpeg from "ffmpeg-static";
import yts from "yt-search";
import config from "../config.js";
import logger from "./logger.js";
import { yt } from "./yt.js";

// One session (call + queue) per chat, at most MAX_CALLS at the same time.
// session = { chat, call, player, queue, cur, timer, ready, opening }
// track   = { n, url, title, sec, by, ac, file, timer }
const sessions = new Map();
const live = (s) => sessions.get(s.chat) === s;
let voip,
  calls,
  sock,
  counter = 0;

const DIR = join(tmpdir(), "wa-bot-music");
const FULL = `All ${config.maxCalls} call slots are in use right now. Try again when one ends.`;
const NONE = "Nothing is playing here.";
const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const userPart = (jid) => String(jid).split(/[:@]/)[0];
const say = (s, text) => sock.sendMessage(s.chat, { text }).catch(() => {});

// The WASM call engine is only loaded the first time somebody asks for music.
async function load(socket) {
  sock = socket;
  if (calls) return;
  if (ffmpeg) process.env.FFMPEG_PATH ??= ffmpeg;
  await rm(DIR, { recursive: true, force: true });
  await import("node-datachannel"); // fail early with the real error (baileys-voip hides it)
  voip = await import("baileys-voip");
  calls = voip.createCallManager(sock);
}

async function find(query) {
  const id = query.match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/)?.[1];
  const video = id
    ? await yts({ videoId: id })
    : (await yts(query)).videos.find(
        (v) => v.seconds > 0 && v.seconds <= config.maxTrackSec,
      );
  if (!video?.seconds || video.seconds > config.maxTrackSec) return null;
  return {
    n: ++counter,
    url: `https://youtu.be/${video.videoId}`,
    title: video.title,
    sec: video.seconds,
    ac: new AbortController(),
  };
}

// Audio goes to disk and ffmpeg reads it from there, so no audio sits in Node's memory.
const download = (t) =>
  yt
    .download(t.url, {
      type: "audio",
      audioFormat: "opus",
      outputDir: join(DIR, String(t.n)),
      filename: "a",
      overwrite: true,
      embedMetadata: false,
      embedThumbnail: false,
      signal: t.ac.signal,
    })
    .then(
      (r) => r.path,
      () => null,
    );

// Start fetching the next track while the current one plays.
const prefetch = (s) => {
  const t = s.queue[0];
  if (t) t.file ??= download(t);
};

const drop = (t) => {
  clearTimeout(t.timer);
  t.ac.abort();
  // Windows keeps the file locked while ffmpeg closes it, so retry and never throw.
  Promise.resolve(t.file)
    .then(() =>
      rm(join(DIR, String(t.n)), {
        recursive: true,
        force: true,
        maxRetries: 8,
        retryDelay: 400,
      }),
    )
    .catch(() => {});
};

function watch(s) {
  const mine = new Set(
    [sock.user?.id, sock.user?.lid].filter(Boolean).map(userPart),
  );
  const listeners =
    s.call.kind === "group"
      ? Array.from(s.call.participants ?? [], (p) =>
          userPart(p?.jid ?? p),
        ).filter((u) => !mine.has(u)).length
      : 1;
  const idle = !listeners || !s.cur;

  if (idle && !s.timer) {
    s.timer = setTimeout(
      () =>
        end(
          s,
          "Left the call: nobody listening or nothing queued for 2 minutes.",
        ),
      config.idleMs,
    );
  } else if (!idle && s.timer) {
    clearTimeout(s.timer);
    s.timer = null;
  }
}

async function next(s, from) {
  if (!live(s) || s.cur !== from) return;
  if (from) drop(from);

  const t = (s.cur = s.queue.shift() ?? null);
  watch(s);
  if (!t) return say(s, "Queue finished. Add more with !play.");

  t.file ??= download(t);
  prefetch(s);
  const path = await t.file;
  if (!live(s) || s.cur !== t) return;
  if (!path) {
    await say(s, `Couldn't download: ${t.title}`);
    return next(s, t);
  }

  s.player.play(voip.createAudioResource(path));
  // Safety net in case the player never reports that it went idle.
  t.timer = setTimeout(() => next(s, t), (t.sec + 20) * 1000);
  say(s, `▶️ *${t.title}* (${fmt(t.sec)})\nRequested by ${t.by}`);
}

async function open(s) {
  try {
    const { CallStatus, AudioPlayerStatus, createAudioPlayer, entersState } =
      voip;
    s.call = isJidGroup(s.chat)
      ? await calls.placeGroupCall(s.chat)
      : await calls.place(s.chat);
    s.player = createAudioPlayer();

    s.call.on(
      "stateChange",
      (_, to) => to.status === CallStatus.Ended && end(s, "The call ended."),
    );
    s.call.on("error", (error) => end(s, "Call error.", error));
    for (const event of ["participantJoin", "participantLeave", "rosterUpdate"])
      s.call.on(event, () => watch(s));
    s.player.on(
      "stateChange",
      (_, to) => to.status === AudioPlayerStatus.Idle && next(s, s.cur),
    );
    s.player.on("error", () => next(s, s.cur));

    watch(s); // nobody has joined yet, so the leave timer starts now
    await entersState(s.call, CallStatus.Active, 90000);
    s.call.subscribe(s.player);
    s.ready = true;
    await next(s, null);
  } catch (error) {
    end(s, "Couldn't start the call.", error);
  }
}

async function end(s, text, error) {
  if (!live(s)) return;
  sessions.delete(s.chat);
  clearTimeout(s.timer);
  if (error) logger.error({ err: error }, "voice call");
  for (const t of [s.cur, ...s.queue]) if (t) drop(t);
  try {
    s.player?.stop();
    await s.call?.hangup();
  } catch {}
  if (text) say(s, text);
}

export async function play(socket, chat, query, by) {
  let s = sessions.get(chat);
  if (!s && sessions.size >= config.maxCalls) return FULL;
  if (s && s.queue.length >= config.maxQueue)
    return `Queue is full (${config.maxQueue}).`;

  // Claim the slot before awaiting anything, so concurrent requests can't overshoot MAX_CALLS.
  if (!s)
    sessions.set(chat, (s = { chat, queue: [], cur: null, ready: false }));
  const fresh = !s.opening && !s.call;
  if (fresh) s.opening = true;

  // If the first request of a new call fails, give the slot back (or open for a request that queued meanwhile).
  const fail = (text) => {
    if (fresh) s.queue.length ? open(s) : live(s) && sessions.delete(chat);
    return text;
  };

  try {
    await load(socket);
  } catch (error) {
    logger.error({ err: error }, "voice engine failed to load");
    return fail(
      "Voice engine isn't available. Check the install (baileys-voip, node-datachannel).",
    );
  }

  let t;
  try {
    t = await find(query);
  } catch (error) {
    logger.error({ err: error }, "search failed");
    return fail("Search failed.");
  }
  if (!t) return fail(`No result under ${fmt(config.maxTrackSec)} minutes.`);

  t.by = by;
  s.queue.push(t);

  if (fresh) {
    open(s);
    return `Calling this ${isJidGroup(chat) ? "group" : "chat"}. Join the call to listen.\n ${t.title} (${fmt(t.sec)})`;
  }
  if (s.ready && !s.cur) next(s, null);
  else prefetch(s);
  return `➕ #${s.queue.length} ${t.title} (${fmt(t.sec)})`;
}

export function skip(chat) {
  const s = sessions.get(chat);
  const t = s?.cur;
  if (!t) return NONE;
  s.player?.stop();
  // Fallback if the player doesn't emit idle after stop(); a no-op when it already advanced.
  setTimeout(() => next(s, t), 1500);
  return `⏭️ Skipped *${t.title}*`;
}

export function stop(chat) {
  const s = sessions.get(chat);
  if (!s) return NONE;
  end(s, "⏹️ Stopped. Left the call.");
  return null;
}

export function queue(chat) {
  const s = sessions.get(chat);
  if (!s) return NONE;
  const lines = s.queue
    .slice(0, 10)
    .map((t, i) => `${i + 1}. ${t.title} (${fmt(t.sec)})`);
  if (s.queue.length > 10) lines.push(`…and ${s.queue.length - 10} more`);
  return [
    s.cur ? `▶️ *${s.cur.title}* (${fmt(s.cur.sec)})` : "Nothing playing yet.",
    ...lines,
  ].join("\n");
}

export const shutdown = () =>
  Promise.all([...sessions.values()].map((s) => end(s)));
