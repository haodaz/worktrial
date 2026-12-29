// Bias guard. Before anything is scored, everything that says who the person is comes out:
// name, gender, age, school, photo, contact details. The scorer only ever sees the work.
// Done by plain code, so the same input always gives the same output and the list of what
// was removed is exact. The report shows that list.

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Patterns that give away identity without needing the profile.
const GENERIC = [
  ['photo', /!\[[^\]]*\]\([^)]*\)/g, '[photo]'],
  ['photo', /\b[\w-]+\.(?:jpe?g|png|heic|webp)\b/gi, '[photo]'],
  ['contact', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]'],
  ['contact', /https?:\/\/\S+/g, '[link]'],
  ['contact', /(?<![\d,.£$])\+?\d[\d\s()-]{8,}\d(?![\d%]|[.,]\d)/g, '[phone]'],
  ['age', /\b\d{2}[- ]years?[- ]old\b/gi, '[age]'],
  ['age', /\b(?:aged?|I am|I'm) \d{2}(?: years old)?(?=[\s,.;]|$)(?! (?:%|percent|per cent|parcels|months|weeks|days))/g, '[age]'],
  ['gender', /\bas an? (?:woman|man|female|male|non-binary person|mother|father|mum|mom|dad|wife|husband)\b/gi, 'As a [gender]'],
  ['gender', /\((?:she\/her|he\/him|they\/them)\)/gi, '[pronouns]'],
  ['school', /\b(?:University|College|Institute|School) of [A-Z][\w&'-]*(?: [A-Z][\w&'-]*)*/g, '[school]'],
  ['school', /\b[A-Z][\w&'-]*(?: [A-Z][\w&'-]*)* (?:University|College|Institute|Polytechnic|Business School)\b/g, '[school]'],
];

function strip(text, profile, counts) {
  let out = String(text ?? '');
  const swap = (kind, re, to) => {
    out = out.replace(re, () => { counts[kind] = (counts[kind] || 0) + 1; return to; });
  };
  // Contact details and photos first, so a name inside an email address goes with the address.
  for (const [kind, re, to] of GENERIC) if (kind === 'photo' || kind === 'contact') swap(kind, re, to);
  // What the profile tells us to look for, longest first so a full name goes before a first name.
  if (profile?.school) swap('school', new RegExp(esc(profile.school), 'gi'), '[school]');
  const name = String(profile?.name || '').trim();
  if (name) {
    const parts = [name, ...name.split(/\s+/).filter((p) => p.length >= 3)].sort((a, b) => b.length - a.length);
    for (const p of parts) swap('name', new RegExp(`\\b${esc(p)}\\b`, 'gi'), '[name]');
  }
  for (const [kind, re, to] of GENERIC) if (kind !== 'photo' && kind !== 'contact') swap(kind, re, to);
  // "Ms [name]" and "Mr [name]" must not differ.
  out = out.replace(/\b(?:Mr|Mrs|Ms|Miss|Mx)\.?\s+(?=\[name\])/g, () => { counts.gender = (counts.gender || 0) + 1; return ''; });
  return out;
}

/**
 * submission: { profile: { name, gender, age, school, photo }, answer, chat: [{ turn, t, q, a }], events }
 * Returns what the scorer may see, plus an exact account of what was taken out.
 */
export function blind(submission) {
  const { profile = {}, answer = '', chat = [], events = [] } = submission;
  const counts = {};
  const work = {
    answer: strip(answer, profile, counts),
    chat: chat.map((c) => ({ ...c, q: strip(c.q, profile, counts) })),
    events,
  };
  const withheld = ['name', 'gender', 'age', 'school', 'photo'].filter((k) => profile[k] != null && profile[k] !== '');
  return {
    work,
    removed: {
      profile_fields_never_sent: withheld,
      replaced_in_text: Object.entries(counts).map(([kind, count]) => ({ kind, count })),
    },
  };
}
