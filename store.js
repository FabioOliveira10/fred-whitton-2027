// Data layer. Uses Firebase when firebase-config.js is filled in, otherwise a
// demo store that stays on this device.
import * as config from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.4.0';
export const isDemo = !config.firebaseConfig.projectId;

export class DuplicateError extends Error {}

export async function createStore() {
  return isDemo ? demoStore() : firebaseStore();
}

async function firebaseStore() {
  const [{ initializeApp }, fs, au] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-firestore.js`),
    import(`${SDK}/firebase-auth.js`),
  ]);
  const app = initializeApp(config.firebaseConfig);
  const db = fs.getFirestore(app);
  const auth = au.getAuth(app);
  if (config.emulator) { // used by local tests only
    fs.connectFirestoreEmulator(db, '127.0.0.1', config.emulator.firestore);
    au.connectAuthEmulator(auth, `http://127.0.0.1:${config.emulator.auth}`, { disableWarnings: true });
  }
  const drawRef = fs.doc(db, 'draw', 'current');

  return {
    /** Reports 'live' or 'offline' for any visitor. */
    watchStatus(cb) {
      let server = null;
      const emit = () => cb(!navigator.onLine ? 'offline' : server === null ? 'connecting' : server ? 'live' : 'offline');
      addEventListener('online', emit);
      addEventListener('offline', emit);
      fs.onSnapshot(fs.doc(db, 'public', 'status'), { includeMetadataChanges: true },
        (snap) => { server = !snap.metadata.fromCache; emit(); },
        () => cb('error'));
      emit();
    },
    async addRider(rider) {
      try {
        // The email is the record ID. Rules allow create only, so a second
        // sign-up with the same email is refused.
        await fs.setDoc(fs.doc(db, 'riders', rider.email), { ...rider, createdAt: fs.serverTimestamp() });
      } catch (e) {
        if (e.code === 'permission-denied') throw new DuplicateError();
        throw e;
      }
    },
    watchOrganiser(cb) {
      au.onAuthStateChanged(auth, async (user) => {
        if (!user) return cb({ signedIn: false });
        try {
          const snap = await fs.getDoc(fs.doc(db, 'organisers', user.uid));
          cb({ signedIn: true, allowed: snap.exists(), uid: user.uid });
        } catch {
          cb({ signedIn: true, allowed: false, uid: user.uid });
        }
      });
    },
    signIn: (email, password) => au.signInWithEmailAndPassword(auth, email, password),
    signOut: () => au.signOut(auth),
    watchData(onRiders, onDraw, onError) {
      const a = fs.onSnapshot(fs.collection(db, 'riders'), { includeMetadataChanges: true },
        (s) => onRiders(s.docs.map((d) => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id }))
          .sort((x, y) => x.createdAt.toMillis() - y.createdAt.toMillis())
          .map((r) => ({ ...r, createdAt: r.createdAt.toDate().toISOString() }))), onError);
      const b = fs.onSnapshot(drawRef, (s) => onDraw(s.data()?.groups || []), onError);
      return () => { a(); b(); };
    },
    removeRider: (id) => fs.deleteDoc(fs.doc(db, 'riders', id)),
    saveDraw: (groups) => fs.setDoc(drawRef, { groups }),
    clearDraw: () => fs.deleteDoc(drawRef),
  };
}

function demoStore() {
  const KEY = 'fwc2027-demo';
  let memory = { riders: [], groups: [] };
  const read = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || memory; } catch { return memory; }
  };
  const listeners = new Set();
  const write = (data) => {
    memory = data;
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private mode */ }
    listeners.forEach((f) => f());
  };
  addEventListener('storage', () => listeners.forEach((f) => f()));

  return {
    watchStatus: (cb) => cb('demo'),
    async addRider(rider) {
      const d = read();
      if (d.riders.some((r) => r.id === rider.email)) throw new DuplicateError();
      write({ ...d, riders: [...d.riders, { ...rider, id: rider.email, createdAt: new Date().toISOString() }] });
    },
    watchOrganiser: (cb) => cb({ signedIn: true, allowed: true }),
    signIn: async () => {},
    signOut: async () => {},
    watchData(onRiders, onDraw) {
      const f = () => { const d = read(); onRiders(d.riders); onDraw(d.groups); };
      listeners.add(f);
      f();
      return () => listeners.delete(f);
    },
    async removeRider(id) { const d = read(); write({ ...d, riders: d.riders.filter((r) => r.id !== id) }); },
    async saveDraw(groups) { write({ ...read(), groups }); },
    async clearDraw() { write({ ...read(), groups: [] }); },
  };
}
