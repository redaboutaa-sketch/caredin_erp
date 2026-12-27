// Language check on every outgoing text. A message with a hit is not sent.
// The patterns are a first filter: a rewording can get past them, so the
// canned replies, which cover most of the volume, also need a legal review.

export interface LanguageHit { index: number; length: number; text: string; why: string; fix: string }

interface Rule { re: RegExp; why: string; fix: string; unless?: RegExp }

// A sentence about CaredIn's own platform-fee invoice may speak of a reminder or
// of collection: that money is CaredIn's. A professional's invoice never may.
const OWN_INVOICE = /\b(?:our|onze) (?:own |eigen )?(?:platform[- ]fee |service[- ]?)?(?:invoice|factuur|servicefactuur)\b|\bCS\d{4}-\d+\b|\bservicefactuur\b/i;

const RULES: Rule[] = [
  { re: /dba[\s-]?proof|dba[\s-]?bestendig|dba[\s-]?safe/gi, why: 'Never claim "DBA-proof"', fix: 'Say "helps limit risks"' },
  { re: /we(?:'ll| will| shall)? (?:sort|arrange|fix|take care of|handle) (?:it|this|that)|wij? regelen (?:het|dat|dit)|komt (?:goed|in orde)/gi, why: 'No "we\'ll sort it" promises', fix: 'Say "the platform makes it possible to..."' },
  { re: /guarantee[ds]?|garant(?:ie|eren|eer)|100% (?:safe|sure|zeker)|we promise|beloven/gi, why: "No guarantees", fix: "Describe what the platform does, without a promise" },
  { re: /(?:we|i) (?:advise|recommend|suggest)[^.?!]{0,40}(?:rate|tarief|€|eur)|(?:you|je|u) (?:should|could|kunt het beste) (?:ask|charge|vragen)[^.?!]{0,30}(?:€|eur|rate|tarief|per hour|per uur)|(?:raise|lower|verhoog|verlaag) (?:your|je|uw) (?:rate|tarief)/gi, why: "No rate advice (Wet DBA)", fix: "Rates are agreed between freelancer and institution" },
  { re: /(?:by|before|uiterlijk|voor) (?:tomorrow|monday|tuesday|wednesday|thursday|friday|morgen|maandag|dinsdag|woensdag|donderdag|vrijdag)|within \d+ (?:hours?|days?|working days?)|binnen \d+ (?:uur|dagen|werkdagen)|will be (?:approved|done|ready) (?:on|by|today|tomorrow)/gi, why: "Never promise a date", fix: "Say what is waiting and that we will let them know" },
  { re: /(?:you are|you're|je bent|u bent) (?:insured|covered|verzekerd|gedekt)|insurance (?:covers|cover is)|verzekering dekt/gi, why: "Never promise insurance cover", fix: "Refer to the policy conditions in the app" },
  { re: /we(?:'ll| will)? (?:find|assign|choose|pick|select)(?: you)? (?:a |the )?(?:freelancer|nurse|carer|replacement)|wij (?:kiezen|zoeken|plaatsen|regelen) (?:een|de) (?:zzp|zzp'er|freelancer|vervanger)/gi, why: "We never choose a freelancer for an institution", fix: 'Say "you can post the shift; freelancers respond themselves"' },
  { re: /we(?:'ll| will)? (?:collect|chase|recover) (?:the |your )?(?:payment|money|invoice)|wij (?:innen|incasseren)/gi, why: "We never collect payments for a freelancer", fix: "Point to the invoice and the reminder option in the app", unless: OWN_INVOICE },
  { re: /risk score|risicoscore|independence (?:indicator|score)|zelfstandigheids(?:indicator|score)/gi, why: "The independence indicator is internal only", fix: "Remove it; never show it to customers" },
];

function sentenceAround(text: string, index: number): string {
  const before = Math.max(text.lastIndexOf(".", index - 1), text.lastIndexOf("!", index - 1), text.lastIndexOf("?", index - 1), text.lastIndexOf("\n", index - 1));
  const ends = [".", "!", "?", "\n"].map((c) => text.indexOf(c, index)).filter((i) => i >= 0);
  return text.slice(before + 1, ends.length ? Math.min(...ends) + 1 : text.length);
}

export function languageCheck(text: string): LanguageHit[] {
  const hits: LanguageHit[] = [];
  for (const rule of RULES) {
    for (const m of text.matchAll(rule.re)) {
      const index = m.index ?? 0;
      if (rule.unless && rule.unless.test(sentenceAround(text, index))) continue;
      hits.push({ index, length: m[0].length, text: m[0], why: rule.why, fix: rule.fix });
    }
  }
  return hits.sort((a, b) => a.index - b.index);
}
