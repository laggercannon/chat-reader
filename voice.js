// Understands what the microphone heard: the two key phrases, and whether people are in a conversation.

const OFF = /\b(?:pause|paws|pose) (?:the )?chat\b/gi; // say "pause chat" (plus what phones mishear it as)
const ON = /\b(?:resume|resumed|presume) (?:the )?chat\b/gi; // say "resume chat"
const last = (re, s) => [...s.matchAll(re)].at(-1)?.index ?? -1;

// "off", "on" or null. ownVoice = what the reader itself just said, so a chatter typing "pause chat" can't trigger it.
export function command(heard, ownVoice = "") {
  const off = last(OFF, ownVoice) < 0 ? last(OFF, heard) : -1;
  const on = last(ON, ownVoice) < 0 ? last(ON, heard) : -1;
  return off === on ? null : off > on ? "off" : "on";
}

// Needs tuning on a real street: how much talking counts as a conversation, and how much quiet ends it.
const WORDS = 30, WINDOW = 15000, QUIET = 5000;
const split = s => s.toLowerCase().match(/[\p{L}\p{N}']+/gu) || [];

export function createTalkMeter() {
  let seen = 0, talk = []; // talk: time of each new word heard
  return {
    newSession() { seen = 0; },
    add(heard, now, ownVoice = "") { // heard = everything since the mic session began
      const words = split(heard), own = new Set(split(ownVoice));
      for (const w of words.slice(seen)) if (!own.has(w)) talk.push(now);
      seen = Math.max(seen, words.length);
    },
    started(now) { talk = talk.filter(t => now - t < WINDOW); return talk.length >= WORDS; },
    quiet(now) { return !talk.length || now - talk.at(-1) > QUIET; },
  };
}
