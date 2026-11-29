import * as L from './logic.js?v=3';
import { createStore, isDemo, DuplicateError } from './store.js';
import { settings } from './firebase-config.js';

const $ = (id) => document.getElementById(id);

/** Builds an element. Text is always inserted as text, never as HTML. */
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== false && c !== ''));
  return node;
}

let store;
let riders = [];
let draw = [];
// Ticked ride leaders, remembered on this device only.
const LEADERS_KEY = 'fwc2027-leaders';
let leaders = new Set();
try { leaders = new Set(JSON.parse(localStorage.getItem(LEADERS_KEY)) || []); } catch { /* private mode */ }
let stopData = null;
let toastTimer;

function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}

async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    $('copyText').value = text;
    $('copyDialog').showModal();
    $('copyText').select();
  }
}

/* Views */
function showView() {
  const organiser = location.hash === '#organiser';
  $('riderView').hidden = organiser;
  $('organiserView').hidden = !organiser;
  $('tabRider').setAttribute('aria-current', String(!organiser));
  $('tabOrganiser').setAttribute('aria-current', String(organiser));
}
addEventListener('hashchange', showView);
showView();

/* Share link */
const shareUrl = location.origin + location.pathname.replace(/index\.html$/, '');
$('shareUrl').value = shareUrl;
$('copyLink').onclick = () => copy(shareUrl, 'Link copied');
$('shareWhatsApp').href = `https://wa.me/?text=${encodeURIComponent(`Fred Whitton 2027 ballot. Add your details here: ${shareUrl}`)}`;

$('privacyText').textContent = `Only ${settings.organiserName} can see the full list. Your group captain gets your name, date of birth and gender to enter the ballot. Everything is used for this ballot only and deleted by ${settings.deleteBy}. Ask ${settings.organiserName} to remove you at any time.`;
for (const g of L.GENDERS) $('gender').append(el('option', { value: g }, g));

const STATUS = {
  connecting: 'Connecting…',
  live: 'Live sync on',
  offline: 'Offline',
  error: 'Sync problem',
  demo: 'Demo: this device only',
};
function setStatus(state) {
  $('status').dataset.state = state;
  $('statusText').textContent = STATUS[state];
}

/* Rider form */
$('riderForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const raw = Object.fromEntries(new FormData(form));
  raw.consent = form.elements.consent.checked;
  const { rider, errors } = L.cleanRider(raw);
  const msg = $('formMessage');
  const say = (kind, ...lines) => {
    msg.className = `message ${kind}`;
    msg.replaceChildren(...lines.map((t) => el('div', {}, t)));
    msg.hidden = false;
    msg.scrollIntoView({ block: 'nearest' });
  };
  if (errors.length) return say('bad', ...errors);
  if (!store) return say('bad', 'Still connecting. Try again in a moment.');
  $('submitButton').disabled = true;
  say('wait', 'Sending…');
  const slow = setTimeout(() => say('wait', 'Not sent yet. Check your signal and keep this page open.'), 8000);
  try {
    await store.addRider(rider);
    form.reset();
    say('good', `Done. ${rider.fullName} is on the list.`);
  } catch (err) {
    if (err instanceof DuplicateError) {
      say('bad', 'Not saved. This email is probably on the list already.', 'To change your details, message the organiser.');
    } else {
      console.error(err);
      say('bad', 'Not saved. Please try again.');
    }
  } finally {
    clearTimeout(slow);
    $('submitButton').disabled = false;
  }
});

/* Organiser */
async function attempt(action, done) {
  try {
    await action();
    if (done) toast(done);
  } catch (err) {
    console.error(err);
    toast('That did not save. Check your connection.');
  }
}

function renderRiders() {
  const first = riders.filter((r) => r.firstTimer).length;
  $('statTotal').textContent = riders.length;
  $('statFirst').textContent = first;
  $('statExp').textContent = riders.length - first;

  renderPlan();
  renderLeaders();

  const dupes = L.findDuplicates(riders);
  $('dupes').hidden = !dupes.length;
  $('dupes').replaceChildren(el('strong', {}, 'Possible duplicates'), ...dupes.map((d) => el('div', {}, d)));

  $('riderList').replaceChildren(...(riders.length ? riders.map((r) => el('li', { className: r.firstTimer ? 'rider first' : 'rider' },
    el('div', { className: 'rider-top' },
      el('strong', {}, r.fullName),
      el('span', { className: r.firstTimer ? 'tag first' : 'tag' }, r.firstTimer ? 'First-timer' : 'Ridden before')),
    el('details', {},
      el('summary', {}, 'Details'),
      el('div', {}, `${r.email} · ${r.phone}`),
      el('div', {}, `Born ${L.formatDob(r.dob)} (${L.ageOn(r.dob)} on ride day) · ${r.gender}`),
      r.club && el('div', {}, `Club: ${r.club}`),
      el('div', {}, `Emergency: ${r.emergencyName}, ${r.emergencyPhone}`),
      el('button', {
        type: 'button', className: 'danger',
        onclick: () => confirm(`Remove ${r.fullName}?`) && attempt(() => store.removeRider(r.id), 'Rider removed'),
      }, 'Remove rider')),
  )) : [el('li', { className: 'empty' }, 'No riders yet. Share the link to start.')]));
}

function renderGroups() {
  const resolved = L.resolveGroups(draw, riders);
  const grouped = new Set(draw.flatMap((g) => g.ids));
  const waiting = riders.filter((r) => !grouped.has(r.id)).length;
  const removed = draw.flatMap((g) => g.ids).filter((id) => !riders.some((r) => r.id === id)).length;
  const stale = draw.length && (waiting || removed);
  $('stale').hidden = !stale;
  $('stale').textContent = stale ? `List changed since the draw (${waiting} new, ${removed} removed). Shuffle again.` : '';
  $('copySummary').disabled = !resolved.length;
  $('clearGroups').disabled = !draw.length;

  $('groups').replaceChildren(...resolved.map((g, i) => {
    const solo = g.members.length === 1;
    const first = g.members.filter((m) => m.firstTimer).length;
    return el('div', { className: 'group' },
      el('h3', {}, `Group ${i + 1}`),
      el('p', { className: 'muted' }, `${solo ? 'Solo' : `${g.members.length} riders`} · ${first} first-timer${first === 1 ? '' : 's'}`),
      el('ul', {}, ...g.members.map((m) => el('li', {},
        m.fullName,
        !solo && m.id === g.captain.id && el('span', { className: 'tag' }, g.led ? 'Leader' : 'Captain'),
        m.firstTimer && el('span', { className: 'tag first' }, 'First-timer')))),
      !solo && el('label', {}, g.led ? 'Leader and captain' : 'Captain',
        el('select', {
          onchange: (e) => {
            const next = resolved.map((x, j) => ({ ids: x.members.map((m) => m.id), captain: j === i ? e.target.value : x.captain.id, ...(x.led && { led: true }) }));
            attempt(() => store.saveDraw(next), 'Captain changed');
          },
        }, ...g.members.map((m) => el('option', { value: m.id, selected: m.id === g.captain.id }, m.fullName)))),
      !solo && el('button', {
        type: 'button', className: 'quiet',
        onclick: () => copy(L.captainPack(g, i + 1), 'Copied. Send to the captain only.'),
      }, 'Copy captain details'));
  }));
}

function renderPlan() {
  const first = riders.filter((r) => r.firstTimer).length;
  const plan = L.planGroups(riders.length, first, $('size').value);
  const list = (key) => plan.map((g) => g[key]).join(', ');
  $('plan').replaceChildren(...(plan.length ? [
    el('strong', {}, `${riders.length} rider${riders.length === 1 ? '' : 's'} makes ${plan.length} group${plan.length === 1 ? '' : 's'}`),
    el('div', {}, `Riders in each: ${list('size')}`),
    el('div', {}, `First-timers in each: ${list('first')}`),
  ] : [el('div', {}, 'Add riders to see the group plan.')]));
}
$('size').onchange = () => { renderPlan(); renderLeaders(); };

const chosenLeaders = () => riders.filter((r) => leaders.has(r.id)).map((r) => r.id);
const groupCount = () => L.planGroups(riders.length, 0, $('size').value).length;

function saveLeaders() {
  try { localStorage.setItem(LEADERS_KEY, JSON.stringify([...leaders])); } catch { /* private mode */ }
  renderLeaderStatus();
}

function renderLeaderStatus() {
  const need = groupCount();
  const have = chosenLeaders().length;
  let text = `Tick ${need}, one per group. Or tick none for random captains.`;
  if (have && have < need) text = `${have} of ${need} chosen. Tick ${need - have} more.`;
  if (have > need) text = `${have} chosen but only ${need} group${need === 1 ? '' : 's'}. Untick ${have - need}.`;
  if (have && have === need) text = `${have} of ${need} chosen. Ready to shuffle.`;
  $('leaderStatus').textContent = text;
  $('leaderStatus').className = !have || have === need ? 'plan' : 'warn';
  $('clearLeaders').hidden = !have;
}

function renderLeaders() {
  $('leaderBox').hidden = !riders.length;
  $('leaderList').replaceChildren(...[...riders].sort((a, b) => a.fullName.localeCompare(b.fullName)).map((r) => el('label', { className: 'check' },
    el('input', {
      type: 'checkbox', checked: leaders.has(r.id),
      onchange: (e) => { if (e.target.checked) leaders.add(r.id); else leaders.delete(r.id); saveLeaders(); },
    }),
    el('span', {}, r.fullName, r.firstTimer && el('span', { className: 'tag first' }, 'First-timer')))));
  renderLeaderStatus();
}
$('clearLeaders').onclick = () => { leaders.clear(); saveLeaders(); renderLeaders(); };

$('shuffle').onclick = () => {
  if (!riders.length) return toast('Add riders first');
  const chosen = chosenLeaders();
  if (chosen.length && chosen.length !== groupCount()) return toast(`Choose ${groupCount()} leaders, or none`);
  if (draw.length && !confirm('Replace the current groups? Rider details are kept.')) return;
  attempt(() => store.saveDraw(L.makeGroups(riders, { size: $('size').value, leaders: chosen })), 'Groups shuffled');
};
$('clearGroups').onclick = () => confirm('Clear the groups? Riders are kept.') && attempt(() => store.clearDraw(), 'Groups cleared');
$('copySummary').onclick = () => copy(L.whatsappSummary(L.resolveGroups(draw, riders)), 'Copied. Paste into WhatsApp.');

function download(name, type, body) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const exportRows = () => L.withGroups(riders, L.resolveGroups(draw, riders));
$('exportCsv').onclick = () => download('fred-whitton-2027-riders.csv', 'text/csv;charset=utf-8', L.toCsv(exportRows()));
$('exportJson').onclick = () => download('fred-whitton-2027-riders.json', 'application/json', JSON.stringify(exportRows(), null, 2));

$('deleteAll').onclick = async () => {
  if (prompt('This deletes every rider for good. Type DELETE to confirm.') !== 'DELETE') return;
  attempt(async () => {
    await Promise.all(riders.map((r) => store.removeRider(r.id)));
    await store.clearDraw();
  }, 'All data deleted');
};

$('addSamples').onclick = () => attempt(async () => {
  const names = ['Jamie Patel', 'Callum Reid', 'Hannah Brooks', 'Owen Davies', 'Maya Singh', 'Ben Gallagher', 'Sophie Kerr', 'Liam Walsh', 'Chloe Ward'];
  for (const [i, fullName] of names.entries()) {
    const { rider } = L.cleanRider({
      fullName, email: `sample${i + 1}@example.com`, phone: `07700 90010${i}`, dob: `19${80 + i}-04-12`,
      gender: i % 2 ? 'Male' : 'Female', emergencyName: 'Sample Contact', emergencyPhone: `07700 90020${i}`,
      firstTimer: i % 2 ? 'no' : 'yes', consent: true,
    });
    await store.addRider(rider).catch((e) => { if (!(e instanceof DuplicateError)) throw e; });
  }
}, 'Sample riders added');

$('signInForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('signInError').textContent = '';
  try {
    await store.signIn($('orgEmail').value.trim(), $('orgPass').value);
    e.target.reset();
  } catch {
    $('signInError').textContent = 'Sign-in failed. Check the email and passcode.';
  }
});
$('signOut').onclick = () => store.signOut();

function onOrganiser({ signedIn, allowed, uid }) {
  const ok = signedIn && allowed;
  $('signInCard').hidden = ok;
  $('dashboard').hidden = !ok;
  $('notAllowed').hidden = !(signedIn && !allowed);
  $('uid').textContent = uid || '';
  $('signOut').hidden = isDemo;
  stopData?.();
  stopData = null;
  if (!ok) {
    riders = [];
    draw = [];
    renderRiders();
    renderGroups();
    return;
  }
  stopData = store.watchData(
    (list) => { riders = list; renderRiders(); renderGroups(); },
    (groups) => { draw = groups; renderGroups(); },
    (err) => { console.error(err); setStatus('error'); toast('Could not load riders.'); });
}

$('demoBanner').hidden = !isDemo;
$('addSamples').hidden = !isDemo;
setStatus('connecting');
createStore().then((s) => {
  store = s;
  store.watchStatus(setStatus);
  store.watchOrganiser(onOrganiser);
}).catch((err) => {
  console.error(err);
  setStatus('error');
  toast('Could not connect. Reload the page.');
});
