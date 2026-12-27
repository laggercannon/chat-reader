// Turns raw Twitch / Kick / TikTok chat data into items, and items into what gets said out loud.
// Item: {p: "T"|"K"|"M" (Twitch, Kick, TikTok), id, user, text, emotes} for a chat message, plus event: "words to announce" for subs, gifts, bits,
// and sent: when it was typed (ms), if the site tells us.

import { spoken } from "./emotes.js";

const unescapeTag = v => v.replace(/\\(.)/g, (_, c) => ({ s: " ", ":": ";", r: "", n: " " }[c] ?? c));
const subs = n => (n > 1 ? `${n} subs` : "a sub");
const months = n => (n > 1 ? `, ${n} months total` : "");
const plural = (n, one) => `${n} ${one}${n == 1 ? "" : "s"}`;

const giftBombs = new Set(); // gift drops already announced. Twitch sends "gifted 5", then 5 single notices: skip the singles

// "25:0-4,12-16/1902:6-10" = which emote sits at which letters
function twitchEmotes(tag, text) {
  const letters = [...text], found = new Map();
  for (const e of (tag || "").split("/").filter(Boolean)) {
    const [id, places] = e.split(":"), [from, to] = places.split(",")[0].split("-");
    found.set(letters.slice(+from, +to + 1).join(""), `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0`);
  }
  return found;
}

// Twitch viewers coming and going (logged-in viewers only, sent in batches, so a few seconds to minutes late).
// seen: "words to show": shown in the chat list, never read out loud, not kept in the history.
function twitchViewer(line) {
  const j = /^:([^!\s]+)!\S+ (JOIN|PART) #\S+$/.exec(line);
  if (!j || /^justinfan\d+$/.test(j[1])) return null; // our own read-only login
  return { p: "T", user: j[1], text: "", seen: j[2] === "JOIN" ? "joined your stream" : "stopped watching" };
}

export function parseTwitch(line) {
  if (/^:\S+ (JOIN|PART) #/.test(line)) return twitchViewer(line);
  const m = /^@(\S+) :(\S+) (PRIVMSG|USERNOTICE) #\S+(?: :(.*))?$/.exec(line);
  if (!m) return null;
  const t = Object.fromEntries(m[1].split(";").map(kv => {
    const i = kv.indexOf("=");
    return [kv.slice(0, i), unescapeTag(kv.slice(i + 1))];
  }));
  const user = t["display-name"] || t.login || m[2].split("!")[0];
  const full = (m[4] || "").replace(/^\x01ACTION (.*)\x01$/, "$1"), text = full.trim();
  const item = { p: "T", id: t.id, user, text, emotes: twitchEmotes(t.emotes, full), sent: +t["tmi-sent-ts"] };

  if (m[3] === "PRIVMSG") {
    if (!t.bits) return text ? item : null;
    item.event = `${user} has just sent ${plural(t.bits, "bit")}`;
    item.text = text.replace(/(^|\s)[a-z]+\d+(?=\s|$)/gi, "").trim(); // drop "Cheer100" (shortcut: also drops words like "room101"; needs Twitch's cheer list to be exact)
    return item;
  }

  const who = /^ananonymousgifter$/i.test(t.login) ? "Anonymous" : user;
  const bomb = t["msg-param-community-gift-id"];
  switch (t["msg-id"]) {
    case "sub":
    case "resub":
      item.event = `${user} has just subbed${months(+t["msg-param-cumulative-months"])}`;
      return item;
    case "giftpaidupgrade":
    case "anongiftpaidupgrade":
    case "primepaidupgrade":
      item.event = `${user} has just subbed`;
      return item;
    case "submysterygift":
      if (bomb) giftBombs.add(bomb);
      return { p: "T", user: who, text: "", event: `${who} gifted you ${subs(+t["msg-param-mass-gift-count"])}` };
    case "subgift":
      if (bomb && giftBombs.has(bomb)) return null;
      return { p: "T", user: who, text: "", event: `${who} gifted you ${subs(1)}` };
  }
  return text ? item : null; // mod announcements, watch streaks: read like a normal message
}

const kickText = s => (s || "").replace(/\[emote:\d+:([^\]]*)\]/g, " $1 ").replace(/\s+/g, " ").trim();

const kickEmotes = s => new Map([...(s || "").matchAll(/\[emote:(\d+):([^\]]*)\]/g)].map(e => [e[2], `https://files.kick.com/emotes/${e[1]}/fullsize`]));

export function parseKick(raw) {
  const e = JSON.parse(raw);
  const d = typeof e.data === "string" && e.data ? JSON.parse(e.data) : e.data || {};
  switch (e.event) {
    case "App\\Events\\ChatMessageEvent": {
      const text = kickText(d.content);
      return text ? { p: "K", id: d.id, user: d.sender.username, text, emotes: kickEmotes(d.content), sent: Date.parse(d.created_at) } : null;
    }
    case "App\\Events\\SubscriptionEvent":
      return { p: "K", user: d.username, text: "", event: `${d.username} has just subbed${months(d.months)}` };
    case "GiftedSubscriptionsEvent":
    case "App\\Events\\GiftedSubscriptionsEvent": {
      // big gifts arrive in chunks with the same id: announce once, with the full total
      if (d.correlation_id && giftBombs.has(d.correlation_id)) return null;
      giftBombs.add(d.correlation_id);
      const who = d.gifter_username || "Anonymous";
      return { p: "K", user: who, text: "", event: `${who} gifted you ${subs(d.gifted_total || d.gifted_usernames.length)}` };
    }
    case "KicksGifted": {
      const who = d.sender.username;
      return { p: "K", user: who, text: kickText(d.message), emotes: kickEmotes(d.message), event: `${who} has just sent ${plural(d.gift.amount, "Kick")}` };
    }
  }
  return null;
}

// TikTok: one message as Euler Stream sends it. Its times come in seconds or in milliseconds.
export function parseTikTok({ type, data: d }) {
  const name = u => spoken({ text: u?.nickname || "" }) || u?.uniqueId || "Someone"; // the name TikTok shows, without its emojis
  const item = { p: "M", id: d?.common?.msgId, user: name(d?.user), text: "", emotes: new Map() };
  const time = +d?.common?.createTime;
  if (time) item.sent = time < 1e11 ? time * 1000 : time;
  switch (type) {
    case "WebcastChatMessage": {
      let text = d.comment || "";
      [...(d.emotes ?? [])].sort((a, b) => b.placeInComment - a.placeInComment).forEach((e, i) => {
        if (!e.emote?.image?.imageUrl) return;
        item.emotes.set("emote" + i, e.emote.image.imageUrl);
        text = text.slice(0, e.placeInComment) + ` emote${i} ` + text.slice(e.placeInComment);
      });
      item.text = text.replace(/\s+/g, " ").trim();
      return item.text ? item : null;
    }
    case "WebcastEmoteChatMessage":
      (d.emoteList ?? []).forEach((e, i) => { if (e.image?.url?.[0]) item.emotes.set("emote" + i, e.image.url[0]); });
      item.text = [...item.emotes.keys()].join(" ");
      return item.text ? item : null;
    case "WebcastGiftMessage": {
      if (d.giftDetails?.giftType === 1 && !d.repeatEnd) return null; // still tapping: announce once, with the total
      const n = d.repeatCount || 1, gift = d.giftDetails?.giftName || "gift";
      item.event = `${item.user} has just sent ${n} ${n > 1 ? gift.replace(/s?$/, "s") : gift}`;
      return item;
    }
    case "superFan": { // TikTok's subs
      const fan = [d.content, d.commonBarrageContent].flatMap(t => t?.piecesList ?? []).find(p => p.userValue?.user)?.userValue.user;
      if (!fan) return null;
      item.user = name(fan);
      item.event = `${item.user} is now a super fan`;
      return item;
    }
  }
  return null;
}

// Spam made short: "W W W W W" -> "W", "SUB NOW SUB NOW SUB NOW" -> "SUB NOW", "hahahahaha" -> "haha". Numbers stay as they are.
const chatWords = item => spoken(item).replace(/https?:\/\/\S+/g, "link")
  .replace(/(^|\s)(\S.{0,60}?)(?:\s+\2){2,}(?=\s|$)/gi, "$1$2")
  .replace(/([^\d\s]{1,4}?)\1{3,}/gi, "$1$1");
const person = item => item.p + item.user.toLowerCase();

// The name rule: say the name only when the person talking changes.
// The same name on two sites counts as two people. After an announcement the next message gets its name again.
// Only the start of a very long message is read (one bot message can take 25 s and hold up everyone else).
// names() false = never say it. Subs, gifts and bits always keep the name.
export function createTalker(names = () => true) {
  let last = null;
  return item => {
    if (item.event) {
      const text = spoken(item).replace(/https?:\/\/\S+/g, "link");
      last = null;
      return text ? `${item.event}: ${text}` : item.event;
    }
    let text = chatWords(item);
    if (text.length > 120) text = text.slice(0, 120).replace(/\s+\S*$/, "");
    if (!names()) { last = null; return text; }
    const key = person(item);
    const same = key === last;
    last = key;
    return same ? text : `${item.user} says: ${text}`;
  };
}

// Messages waiting to be read. Used by the page and by the PC radio.
// It stays close to live: reads faster when messages pile up, and skips chat older than 10 s (it's still on screen).
// Spam: the same words are read once while they wait, the same person can't repeat them for 30 s,
// and someone with more than 3 messages waiting keeps only the newest 3 and goes behind everyone else for 30 s. Subs, gifts and bits are never skipped.
const TOO_OLD = 10000, REPEAT = 30000, PER_PERSON = 3;
export function createLine(clock = Date.now) {
  let clockGap = Infinity; // phone clock minus the site's clock, so a phone with the wrong time doesn't skip everything
  let waiting = [], current = null, paused = false, names = true, talker = createTalker(() => names);
  const recent = new Map(); // person + words -> when it was read
  const flooded = new Map(); // person -> when they last sent too many
  const trim = () => { // after a pause: every sub, gift and bits, but only the 5 newest messages
    const old = new Set(waiting.filter(i => !i.event).slice(0, -5));
    waiting = waiting.filter(i => !old.has(i));
  };
  return {
    get size() { return waiting.length; },
    get paused() { return paused; },
    get current() { return current; }, // the message take() gave last
    set names(v) { names = v; },
    push(item) {
      if (!item.event && !spoken(item)) return; // only emotes: nothing to say
      const now = clock();
      item.at = now;
      if (item.sent) { // messages held back while the phone was in another app arrive late: count from when they were typed
        clockGap = Math.min(clockGap, now - item.sent);
        item.at = item.sent + clockGap;
      }
      if (!item.event) {
        const words = chatWords(item).toLowerCase(), same = i => i && !i.event && chatWords(i).toLowerCase() === words;
        if (same(current) || now - recent.get(person(item) + " " + words) < REPEAT) return;
        const twin = waiting.find(same);
        if (twin) { twin.at = Math.max(twin.at, item.at); return; }
        const theirs = waiting.filter(i => !i.event && person(i) === person(item));
        if (theirs.length >= PER_PERSON) { flooded.set(person(item), now); waiting.splice(waiting.indexOf(theirs[0]), 1); }
      }
      waiting.push(item); if (paused) trim();
    },
    take() { // the next words to say, or null
      if (paused) return null;
      waiting = waiting.filter(i => i.event || clock() - i.at < TOO_OLD);
      if (!waiting.length) return null;
      const first = waiting.findIndex(i => i.event || !(clock() - flooded.get(person(i)) < REPEAT));
      current = waiting.splice(Math.max(0, first), 1)[0];
      if (!current.event) {
        for (const [key, at] of recent) if (clock() - at >= REPEAT) recent.delete(key);
        recent.set(person(current) + " " + chatWords(current).toLowerCase(), clock());
      }
      return talker(current);
    },
    get speed() { return Math.min(1.5, 1.1 + waiting.length * 0.1); }, // ask after take()
    done() { current = null; },
    pause() {
      if (paused) return;
      paused = true;
      if (current?.event) waiting.unshift(current); // a sub or gift that got cut off is read again later
      current = null;
      trim();
    },
    resume() {
      for (const i of waiting) i.at = clock(); // what was kept during the pause still gets read
      paused = false; talker = createTalker(() => names);
    },
    clear() { waiting = []; current = null; },
  };
}
