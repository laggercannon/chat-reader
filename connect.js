// Read-only connections to Twitch, Kick and TikTok chat that reconnect by themselves. Used by the page and by the PC radio.
import { parseTwitch, parseKick, parseTikTok } from "./chat.js";
import { loadTwitchEmotes, loadKickEmotes } from "./emotes.js";

export const ME = { twitch: "itsprovisionzz", kickRoom: "4011621", kickChannel: "4022391", kickUser: "4101437" }; // kick.com/itsprovisionzz
// shortcut: Kick's public key is fixed here because Kick won't give it to other websites; update it if Kick shows "key changed"
const KICK_URL = "wss://ws-us2.pusher.com/app/34bf7a0ff419a2a775b9?protocol=7&client=js&version=8.4.0&flash=false";

// closed(code, reason) can answer {text, wait}: what to show, and how long until the next try (0 = stop trying)
function connection(label, { onStatus, onNote }, url, hello, ping, onData, silence = 15000, closed = () => {}) {
  let ws = null, timer = 0, heard = 0, wasUp = false;
  const status = (ok, text) => onStatus(label, ok, text);
  const self = {
    up() { wasUp = true; status(true, "connected"); },
    problem: onNote,
    send: s => ws.send(s),
    open() {
      self.drop();
      status(false, wasUp ? "reconnecting…" : "connecting…");
      const me = ws = new WebSocket(url);
      heard = Date.now();
      ws.onopen = () => hello(self);
      ws.onmessage = m => {
        if (ws !== me) return;
        heard = Date.now();
        try { onData(m.data, self); } catch (e) { console.error(label, e, m.data); } // one odd message must not stop the reader
      };
      ws.onclose = e => {
        if (ws !== me) return;
        self.drop();
        const { text = "reconnecting…", wait = 3000 } = closed(e.code, e.reason) ?? {};
        status(false, text);
        if (wait) timer = setTimeout(self.open, wait);
      };
    },
    drop() { clearTimeout(timer); const old = ws; ws = null; old?.close(); },
    off() { self.drop(); wasUp = false; status(false, "off"); },
    // Every 5 s: say hi. Nothing heard for a while means the signal died without telling us.
    check() {
      if (!ws) return;
      if (Date.now() - heard > silence) return self.open();
      if (ping && ws.readyState === 1) ws.send(ping);
    },
  };
  return self;
}

export const connectTwitch = (name, hooks) => connection("Twitch", hooks, "wss://irc-ws.chat.twitch.tv:443",
  c => { // "justinfan" = read only, no login; it cannot post
    c.send("CAP REQ :twitch.tv/tags twitch.tv/commands twitch.tv/membership"); // membership = who joins and leaves
    c.send("NICK justinfan" + (10000 + Math.floor(Math.random() * 80000)));
    c.send("JOIN #" + name);
  },
  "PING :hi",
  (data, c) => {
    for (const l of data.split("\r\n")) {
      if (l.startsWith("PING")) c.send("PONG" + l.slice(4));
      else if (/ ROOMSTATE #/.test(l)) { c.up(); loadTwitchEmotes(/[@;]room-id=(\d+)/.exec(l)?.[1]); }
      else if (/^:\S+ RECONNECT/.test(l)) c.open();
      else hooks.onItem(parseTwitch(l));
    }
  });

export const connectKick = (room, channel, user, hooks) => connection("Kick", hooks, KICK_URL, () => {}, '{"event":"pusher:ping","data":{}}',
  (data, c) => {
    const e = JSON.parse(data);
    if (e.event === "pusher:connection_established") {
      loadKickEmotes(user);
      for (const ch of [`chatrooms.${room}.v2`, `chatroom_${room}`, `channel_${channel}`]) // chat + subs, gifted subs, Kicks
        c.send(JSON.stringify({ event: "pusher:subscribe", data: { auth: "", channel: ch } }));
    } else if (e.event === "pusher_internal:subscription_succeeded") c.up();
    else if (e.event === "pusher:error" && e.data?.code === 4001) c.problem("Kick changed something, so its chat can't load. The Chat Reader needs an update.");
    else hooks.onItem(parseKick(data));
  });

// TikTok has no open chat feed. Euler Stream reads it for us; everyone uses their own free key (1,500 connects a day).
export function connectTikTok(name, key, hooks) {
  let up = false;
  return connection("TikTok", hooks, "wss://ws.eulerstream.com?" + new URLSearchParams({ uniqueId: name, apiKey: key }), () => { up = false; }, null,
    (data, c) => {
      for (const m of JSON.parse(data).messages) {
        if (!up && /^(roomInfo|tiktok\.connect|Webcast)/.test(m.type)) { up = true; c.up(); }
        hooks.onItem(parseTikTok(m));
      }
    },
    60000, // it can't be pinged, and a small live can be quiet for a while
    (code, reason) => {
      if ([4400, 4401, 4403].includes(code)) {
        hooks.onNote("TikTok chat can't connect. Tap Stop and check the TikTok name and key. (" + reason + ")");
        return { text: "check key", wait: 0 };
      }
      if (code === 4404 || code === 4005) return { text: "not live", wait: 60000 };
      if (code === 4429 || (code >= 4000 && !up)) return { wait: 60000 }; // don't burn the day's connects
    });
}
