// Checks words before anything is made or sent. This is a first filter; a person still approves every sound in Tallgrove.
const BLOCKED = "fuck fucking shit bitch bastard asshole dick cock pussy cunt whore slut porn porno sex sexy sexual nude naked rape kill killing murder suicide gun guns stab stabbing bloody gore cocaine heroin marijuana drugs drunk beer vodka whisky cigarette cigarettes gambling casino bet betting nazi terrorist bomb hate stupid idiot dumb".split(" ");
const SET = new Set(BLOCKED), LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", $: "s", "@": "a", "!": "i" };
const norm = (s) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
export function checkWords(text) {
  const t = norm(String(text ?? "")), plain = t.match(/[a-z]+/g) ?? [], swapped = (t.match(/[a-z0-9$@!]+/g) ?? []).map((w) => w.replace(/!+$/, "").replace(/[013457$@!]/g, (c) => LEET[c]));
  return [...new Set([...plain, ...swapped].filter((w) => SET.has(w)))];
}
/** Copying a named artist or song is a rights problem in a paid app, so it is refused. */
export function namesArtist(text) {
  return /\b(?:in the (?:style|voice) of|(?:sounds?|sings?|singing) (?:just |exactly )?like|similar to|cover of|remix of|inspired by|by the (?:band|artist|singer))\s+(?!(?:a|an|the|my|your|some|birds?|rain|children|kids|bells?|water|waves|wind)\b)[A-Z0-9]/.test(String(text ?? "").replace(/\b(In the|Sounds?|Sings?|Similar|Cover|Remix|Inspired|By the)\b/g, (m) => m.toLowerCase()));
}
export function checkRequest({ prompt, lyrics, title }) {
  const bad = checkWords([prompt, lyrics, title].join(" \n "));
  if (bad.length) return { field: checkWords(prompt).length ? "prompt" : checkWords(lyrics).length ? "lyrics" : "title", message: `Not right for a children's app: ${bad.join(", ")}. Change ${bad.length > 1 ? "those words" : "that word"} and try again.` };
  if (namesArtist(prompt)) return { field: "prompt", message: "Describe the sound instead of naming an artist or song. Copying someone's style can cause rights problems in a paid app." };
  return null;
}
