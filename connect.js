// Read-only connections to Twitch and Kick chat that reconnect by themselves. Used by the page and by the PC radio.
import { parseTwitch, parseKick } from "./chat.js";
import { loadTwitchEmotes, loadKickEmotes } from "./emotes.js";

export const ME = { twitch: "itsprovisionzz", kickRoom: "4011621", kickChannel: "4022391", kickUser: "4101437" }; // kick.com/itsprovisionzz
// shortcut: Kick's public key is fixed here because Kick won't give it to other websites; update it if Kick shows "key changed"
const KICK_URL = "wss://ws-us2.pusher.com/app/34bf7a0ff419a2a775b9?protocol=7&client=js&version=8.4.0&flash=false";

function connection(label, { onStatus, onNote }, url, hello, ping, onData) {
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
      ws.onclose = () => { if (ws === me) { self.drop(); status(false, "reconnecting…"); timer = setTimeout(self.open, 3000); } };
    },
    drop() { clearTimeout(timer); const old = ws; ws = null; old?.close(); },
    off() { self.drop(); wasUp = false; status(false, "off"); },
    // Every 5 s: say hi. Nothing heard for 15 s means the signal died without telling us.
    check() {
      if (!ws) return;
      if (Date.now() - heard > 15000) return self.open();
      if (ws.readyState === 1) ws.send(ping);
    },
  };
  return self;
}

export const connectTwitch = (name, hooks) => connection("Twitch", hooks, "wss://irc-ws.chat.twitch.tv:443",
  c => { // "justinfan" = read only, no login; it cannot post
    c.send("CAP REQ :twitch.tv/tags twitch.tv/commands");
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
