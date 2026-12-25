// Emotes: shown as pictures, never read out loud. Covers Twitch, Kick, 7TV, BetterTTV and FrankerFaceZ.

const shared = new Map(); // 7TV, BTTV, FFZ: word -> picture. Twitch and Kick's own emotes come with each message (item.emotes)
const loaded = new Set();

async function load(url, read) {
  if (loaded.has(url)) return;
  try {
    const r = await fetch(url);
    if (r.ok) for (const [word, picture] of read(await r.json())) if (picture) shared.set(word, picture);
    if (r.ok || r.status === 404) loaded.add(url); // 404 = this channel doesn't use that service
  } catch { /* no signal: tried again at the next reconnect */ }
}
const seventv = set => (set?.emotes ?? []).map(e => [e.name, `https:${e.data.host.url}/2x.webp`]);
const bttv = list => (list ?? []).map(e => [e.code, `https://cdn.betterttv.net/emote/${e.id}/2x`]);
const ffz = d => Object.values(d.sets).flatMap(s => s.emoticons).map(e => [e.name, e.urls[2] ?? e.urls[1]]);

export function loadTwitchEmotes(id) {
  load("https://7tv.io/v3/emote-sets/global", seventv);
  load("https://api.betterttv.net/3/cached/emotes/global", bttv);
  load("https://api.frankerfacez.com/v1/set/global", ffz);
  load("https://7tv.io/v3/users/twitch/" + id, d => seventv(d.emote_set));
  load("https://api.betterttv.net/3/cached/users/twitch/" + id, d => [...bttv(d.channelEmotes), ...bttv(d.sharedEmotes)]);
  load("https://api.frankerfacez.com/v1/room/id/" + id, ffz);
}
export function loadKickEmotes(userId) {
  load("https://7tv.io/v3/emote-sets/global", seventv);
  load("https://7tv.io/v3/users/kick/" + userId, d => seventv(d.emote_set));
}

// The message cut into text and emotes: ["hi ", {word, picture}, " bro"]
export function parts(item) {
  const out = [];
  for (const piece of item.text.split(/(\s+)/)) {
    const picture = item.emotes?.get(piece) ?? shared.get(piece);
    if (picture) out.push({ word: piece, picture });
    else if (typeof out.at(-1) === "string") out[out.length - 1] += piece;
    else out.push(piece);
  }
  return out;
}

const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}️‍⃣]/gu;
const STICKER = /\[[a-z]+\]/gi; // TikTok's own emojis arrive as words: [laughcry]
// The words to read out loud: no emotes, no emojis. Empty if there is nothing else.
export const spoken = item => parts(item).map(p => (typeof p === "string" ? p : " ")).join("").replace(item.p === "M" ? STICKER : "", " ").replace(EMOJI, " ").replace(/\s+/g, " ").trim();
