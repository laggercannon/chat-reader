// Pretend messages in Twitch's, Kick's and TikTok's real format. Used by the Test button and by test.mjs.
import { parseTwitch, parseKick, parseTikTok } from "./chat.js";
export const parseSample = s => (s.twitch ? parseTwitch(s.twitch) : s.kick ? parseKick(s.kick) : parseTikTok(s.tiktok));

const tw = (user, text, extra = "") => ({ twitch: `@badge-info=;badges=;color=#0000FF;display-name=${user};emotes=;id=x;mod=0;${extra}room-id=1;user-id=1 :${user.toLowerCase()}!u@u.tmi.twitch.tv PRIVMSG #itsprovisionzz :${text}` });
const notice = (user, id, extra = "", text = "") => ({ twitch: `@badge-info=;badges=;color=;display-name=${user};emotes=;id=x;login=${user.toLowerCase()};mod=0;msg-id=${id};${extra}room-id=1;system-msg=x;user-id=1 :tmi.twitch.tv USERNOTICE #itsprovisionzz${text && " :" + text}` });
const ki = (event, channel, data) => ({ kick: JSON.stringify({ event, data: JSON.stringify(data), channel }) });
const kc = (user, content) => ki("App\\Events\\ChatMessageEvent", "chatrooms.4011621.v2", { id: "x", chatroom_id: 4011621, content, type: "message", sender: { id: 1, username: user, slug: user.toLowerCase(), identity: { color: "#FF2C56", badges: [] } } });
const tt = (type, nickname, data) => ({ tiktok: { type, data: { common: { msgId: "x", createTime: "0" }, user: { uniqueId: nickname.toLowerCase(), nickname }, ...data } } });
const tc = (nickname, comment, emotes = []) => tt("WebcastChatMessage", nickname, { comment, emotes });
const tg = (nickname, giftName, giftType, repeatCount, repeatEnd) => tt("WebcastGiftMessage", nickname, { giftDetails: { giftName, giftType }, repeatCount, repeatEnd });

const all = [
  // Pro's own example, then the same name on Kick, then back to Twitch
  [tw("itsprovisionzz", "Hi"), "itsprovisionzz says: Hi"],
  [tw("itsprovisionzz", "How are you doing?"), "How are you doing?"],
  [tw("itsprovisionzz", "Oh, that's nice"), "Oh, that's nice"],
  [tw("Person2", "What are you doing today?"), "Person2 says: What are you doing today?"],
  [tw("itsprovisionzz", "Hello again"), "itsprovisionzz says: Hello again"],
  [kc("Itsprovisionzz", "Hi from Kick"), "Itsprovisionzz says: Hi from Kick"],
  [kc("Itsprovisionzz", "Still me on Kick [emote:37230:POLICE]"), "Still me on Kick"],
  [tw("itsprovisionzz", "Back on Twitch"), "itsprovisionzz says: Back on Twitch"],
  // Emotes and emojis are shown, not read
  [tw("itsprovisionzz", "nice Kappa one 😂🔥", "emotes=25:5-9;"), "nice one"],
  // Twitch subs, gifts, bits
  [notice("TwitchFan", "sub", "msg-param-cumulative-months=1;"), "TwitchFan has just subbed"],
  [notice("TwitchFan", "resub", "msg-param-cumulative-months=5;", "love the stream"), "TwitchFan has just subbed, 5 months total: love the stream"],
  [notice("TwitchGifter", "subgift", "msg-param-gift-months=1;msg-param-recipient-display-name=Lucky;"), "TwitchGifter gifted you a sub"],
  [notice("TwitchGifter", "submysterygift", "msg-param-community-gift-id=77;msg-param-mass-gift-count=2;"), "TwitchGifter gifted you 2 subs"],
  [notice("TwitchGifter", "subgift", "msg-param-community-gift-id=77;msg-param-recipient-display-name=A;"), null],
  [notice("TwitchGifter", "subgift", "msg-param-community-gift-id=77;msg-param-recipient-display-name=B;"), null],
  [notice("AnAnonymousGifter", "subgift", "msg-param-recipient-display-name=C;"), "Anonymous gifted you a sub"],
  [tw("BigSpender", "Cheer100 nice outfit", "bits=100;"), "BigSpender has just sent 100 bits: nice outfit"],
  [tw("BigSpender", "where is this?"), "BigSpender says: where is this?"],
  [notice("ModGuy", "announcement", "", "Follow the stream"), "ModGuy says: Follow the stream"],
  // Kick subs, gifts, Kicks
  [ki("App\\Events\\SubscriptionEvent", "chatrooms.4011621.v2", { chatroom_id: 4011621, username: "KickFan", months: 1 }), "KickFan has just subbed"],
  [ki("GiftedSubscriptionsEvent", "chatroom_4011621", { chatroom_id: 4011621, gifted_usernames: ["a"], gifter_username: "KickGifter", gifter_total: 1 }), "KickGifter gifted you a sub"],
  [ki("GiftedSubscriptionsEvent", "chatroom_4011621", { chatroom_id: 4011621, gifted_usernames: ["a", "b", "c", "d", "e"], gifter_username: "KickGifter", gifter_total: 6 }), "KickGifter gifted you 5 subs"],
  [ki("GiftedSubscriptionsEvent", "chatroom_4011621", { gifted_usernames: ["a", "b"], gifter_username: "KickWhale", gifted_total: 50, correlation_id: "z" }), "KickWhale gifted you 50 subs"],
  [ki("GiftedSubscriptionsEvent", "chatroom_4011621", { gifted_usernames: ["c", "d"], gifter_username: "KickWhale", gifted_total: 50, correlation_id: "z" }), null],
  [ki("KicksGifted", "channel_4022391", { message: "lets go", sender: { id: 1, username: "KickSpender" }, gift: { gift_id: "rage_quit", name: "Rage Quit", amount: 500 } }), "KickSpender has just sent 500 Kicks: lets go"],
  // TikTok chat, gifts, super fans
  [tc("itsprovisionzz", "Hi from TikTok"), "itsprovisionzz says: Hi from TikTok"],
  [tc("🌸 TikFan 🌸", "that was crazy [laughcry][wow]"), "TikFan says: that was crazy"],
  [tg("TikGifter", "Rose", 1, 3, 0), null],
  [tg("TikGifter", "Rose", 1, 5, 1), "TikGifter has just sent 5 Roses"],
  [tg("TikGifter", "Galaxy", 2, 1, 0), "TikGifter has just sent 1 Galaxy"],
  [{ tiktok: { type: "superFan", data: { content: { piecesList: [{ stringValue: "" }, { userValue: { user: { uniqueId: "bigfan", nickname: "BigFan" } } }] } } } }, "BigFan is now a super fan"],
];
export const samples = all.map(a => a[0]);
export const expected = all.map(a => a[1]);
