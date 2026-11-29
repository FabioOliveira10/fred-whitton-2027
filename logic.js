// Pure helpers. No browser or Firebase code here, so they can be tested with Node.

export const EVENT_DATE = '2027-05-09';
export const MIN_AGE = 16; // organiser FAQ. Applied here on ride day.
export const GENDERS = ['Female', 'Male', 'Non-binary / other', 'Prefer not to say'];

export function ageOn(dob, onDate = EVENT_DATE) {
  const [y, m, d] = dob.split('-').map(Number);
  const [Y, M, D] = onDate.split('-').map(Number);
  return Y - y - (M < m || (M === m && D < d) ? 1 : 0);
}

export const formatDob = (dob) => dob.split('-').reverse().join('/');

const digits = (s) => String(s).replace(/\D/g, '');

/** Turns raw form values into a clean rider, or returns a list of errors. */
export function cleanRider(raw) {
  const t = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');
  const rider = {
    fullName: t(raw.fullName),
    email: t(raw.email).toLowerCase(),
    phone: t(raw.phone),
    dob: t(raw.dob),
    gender: t(raw.gender),
    club: t(raw.club),
    emergencyName: t(raw.emergencyName),
    emergencyPhone: t(raw.emergencyPhone),
    firstTimer: raw.firstTimer === 'yes',
    prefSize: Number(raw.prefSize),
    consent: raw.consent === true,
  };
  const errors = [];
  if (rider.fullName.length < 2 || rider.fullName.length > 80) errors.push('Enter your full name.');
  if (!/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(rider.email) || rider.email.length > 120) errors.push('Enter a valid email.');
  if (digits(rider.phone).length < 10 || rider.phone.length > 30) errors.push('Enter a valid mobile number.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rider.dob) || Number.isNaN(Date.parse(rider.dob)) || rider.dob < '1920-01-01') {
    errors.push('Enter your date of birth.');
  } else if (ageOn(rider.dob) < MIN_AGE) {
    errors.push(`Riders must be at least ${MIN_AGE}.`);
  }
  if (!GENDERS.includes(rider.gender)) errors.push('Choose a gender option.');
  if (rider.club.length > 80) errors.push('Club name is too long.');
  if (!rider.emergencyName || rider.emergencyName.length > 80) errors.push('Enter an emergency contact name.');
  if (digits(rider.emergencyPhone).length < 10 || rider.emergencyPhone.length > 30) errors.push('Enter a valid emergency phone.');
  else if (digits(rider.emergencyPhone) === digits(rider.phone)) errors.push('Emergency phone must be different from yours.');
  if (!['yes', 'no'].includes(raw.firstTimer)) errors.push('Say if this is your first Fred Whitton.');
  if (![1, 2, 3, 4].includes(rider.prefSize)) errors.push('Choose a group size.');
  if (!rider.consent) errors.push('Tick the privacy box.');
  return { rider, errors };
}

export function shuffle(list, random = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Builds groups.
 * size: 'auto' (fewest groups of up to 4, no lone rider if avoidable) or 1 to 4 (maximum per group).
 * Group sizes differ by at most 1, and so does the number of first-timers in each mixed group.
 */
export function makeGroups(riders, { size = 'auto', keepSolo = true, firstTimersSolo = false } = {}, random = Math.random) {
  const alone = (r) => (firstTimersSolo && r.firstTimer) || (keepSolo && r.prefSize === 1);
  const mixed = riders.filter((r) => !alone(r));
  const max = size === 'auto' ? 4 : Number(size);
  const count = Math.ceil(mixed.length / max);
  const groups = Array.from({ length: count }, () => []);

  // Deal first-timers, then everyone else, one at a time round the table.
  const queue = [
    ...shuffle(mixed.filter((r) => r.firstTimer), random),
    ...shuffle(mixed.filter((r) => !r.firstTimer), random),
  ];
  queue.forEach((r, i) => groups[i % count].push(r));

  const all = [...shuffle(groups, random), ...shuffle(riders.filter(alone), random).map((r) => [r])];
  return all.map((members) => {
    const experienced = members.filter((m) => !m.firstTimer);
    const captain = shuffle(experienced.length ? experienced : members, random)[0];
    return { ids: shuffle(members, random).map((m) => m.id), captain: captain.id };
  });
}

/** Swaps stored IDs for rider records and drops anyone since removed. */
export function resolveGroups(groups, riders) {
  const byId = new Map(riders.map((r) => [r.id, r]));
  return groups
    .map((g) => {
      const members = g.ids.map((id) => byId.get(id)).filter(Boolean);
      return { members, captain: members.find((m) => m.id === g.captain) || members[0], lost: g.ids.length - members.length };
    })
    .filter((g) => g.members.length);
}

export function whatsappSummary(resolved) {
  const out = ['🚴 *Fred Whitton 2027: ballot groups*', ''];
  resolved.forEach((g, i) => {
    const solo = g.members.length === 1;
    out.push(`*Group ${i + 1}* ${solo ? '(solo)' : `(${g.members.length} riders)`}`);
    g.members.forEach((m) => {
      const captain = !solo && m.id === g.captain.id;
      out.push(`${captain ? '👑' : '•'} ${m.fullName}${m.firstTimer ? ' 🆕' : ''}`);
    });
    out.push('');
  });
  out.push('👑 = captain (enters the group, gets the result)');
  out.push('🆕 = first time at the Fred');
  out.push('');
  out.push('📅 Ballot: 1 to 10 Dec 2026, closes 21:00');
  out.push('⚠️ One entry per person. Duplicates are excluded.');
  return out.join('\n');
}

/** Details a captain needs to enter their group. Send privately, not to the group chat. */
export function captainPack(group, number) {
  return [
    `Group ${number}. Captain: ${group.captain.fullName}`,
    '',
    ...group.members.map((m) => `${m.fullName} | DOB ${formatDob(m.dob)} | ${m.gender}`),
  ].join('\n');
}

/** Warns about people who may have signed up twice with different emails. */
export function findDuplicates(riders) {
  const seen = new Map();
  for (const r of riders) {
    const phone = digits(r.phone).replace(/^(0044|44|0)/, '');
    for (const key of [`phone ${phone}`, `name and DOB ${r.fullName.toLowerCase()} ${r.dob}`]) {
      seen.set(key, [...(seen.get(key) || []), r.fullName]);
    }
  }
  return [...seen].filter(([, n]) => n.length > 1).map(([k, n]) => `${n.join(' and ')}: same ${k.startsWith('phone') ? 'phone number' : 'name and date of birth'}`);
}

const CSV_COLUMNS = [
  ['Full Name', 'fullName'], ['Email', 'email'], ['Mobile', 'phone'], ['Date of Birth', 'dob'], ['Gender', 'gender'],
  ['Club', 'club'], ['Emergency Name', 'emergencyName'], ['Emergency Phone', 'emergencyPhone'],
  ['First-Timer', 'firstTimer'], ['Preferred Size', 'prefSize'], ['Group', 'group'], ['Captain', 'captain'],
];

export function withGroups(riders, resolved) {
  return riders.map((r) => {
    const i = resolved.findIndex((g) => g.members.some((m) => m.id === r.id));
    return { ...r, group: i < 0 ? '' : i + 1, captain: i >= 0 && resolved[i].captain.id === r.id ? 'Yes' : '' };
  });
}

export function toCsv(rows) {
  const cell = (v) => {
    let s = typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v ?? '');
    // Stops spreadsheet apps running a typed value as a formula.
    if (/^[=@\t\r]/.test(s) || (/^[+-]/.test(s) && !/^[+-][\d\s()-]*$/.test(s))) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return '﻿' + [CSV_COLUMNS.map(([h]) => cell(h)), ...rows.map((r) => CSV_COLUMNS.map(([, k]) => cell(r[k])))]
    .map((row) => row.join(',')).join('\r\n');
}
