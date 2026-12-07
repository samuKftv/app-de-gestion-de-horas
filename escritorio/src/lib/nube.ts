// Conexión con Firebase: cuenta con correo y contraseña, y datos en Firestore con copia en este ordenador.
import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence, createUserWithEmailAndPassword, indexedDBLocalPersistence, initializeAuth,
  onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, type Auth,
} from 'firebase/auth';
import {
  collection, deleteDoc, doc, initializeFirestore, onSnapshot, persistentLocalCache,
  persistentSingleTabManager, setDoc, writeBatch, type Firestore,
} from 'firebase/firestore';
import { estado, poner, recibir, usarBackend, type Backend } from './datos.ts';
import { importarAntiguo, contarAntiguo } from './importar.ts';
import { configPorDefecto, type Config, type Datos } from './modelo.ts';

const FIREBASE = {
  apiKey: 'AIzaSyBlMGgowwjsD1R_zo0SQvNYshK7m6Ognic',
  authDomain: 'app-de-gestion-de-horas.firebaseapp.com',
  projectId: 'app-de-gestion-de-horas',
  storageBucket: 'app-de-gestion-de-horas.firebasestorage.app',
  messagingSenderId: '328178729470',
  appId: '1:328178729470:web:bc32200ed3cefeec1640af',
};

let auth: Auth;
let db: Firestore;
let soltar: (() => void)[] = [];

const ruta = (uid: string, ...p: string[]) => ['usuarios', uid, ...p].join('/');
const COL = { docentes: 'escritorio_docentes', grupos: 'escritorio_grupos' } as const;

export function arrancarNube() {
  const app = initializeApp(FIREBASE);
  auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentSingleTabManager(undefined) }), ignoreUndefinedProperties: true });
  onAuthStateChanged(auth, (u) => {
    soltar.forEach((f) => f());
    soltar = [];
    if (!u) { usarBackend(null); poner({ fase: 'entrar', usuario: null, datos: null }); return; }
    poner({ usuario: { uid: u.uid, email: u.email || '' }, fase: 'cargando' });
    escuchar(u.uid);
  });
  const red = () => actualizarSinc();
  addEventListener('online', red);
  addEventListener('offline', red);
}

const pendientes = { config: false, docentes: false, grupos: false };
function actualizarSinc() {
  const p = pendientes.config || pendientes.docentes || pendientes.grupos;
  poner({ sinc: !navigator.onLine ? 'sin-conexion' : p ? 'pendiente' : 'guardado' });
}

function escuchar(uid: string) {
  const b: Backend = {
    guardarConfig: (c) => setDoc(doc(db, ruta(uid, 'escritorio', 'config')), c).catch(fallo),
    guardar: (col, x) => setDoc(doc(db, ruta(uid, COL[col], x.id)), x).catch(fallo),
    borrar: (col, id) => deleteDoc(doc(db, ruta(uid, COL[col], id))).catch(fallo),
    salir: () => signOut(auth),
  };
  usarBackend(b);
  let hayConfig = false;
  soltar.push(onSnapshot(doc(db, ruta(uid, 'escritorio', 'config')), { includeMetadataChanges: true }, async (s) => {
    pendientes.config = s.metadata.hasPendingWrites;
    actualizarSinc();
    if (s.exists()) {
      hayConfig = true;
      recibir({ config: s.data() as Config });
      if (estado().fase === 'cargando' || estado().fase === 'importar') poner({ fase: 'listo' });
      return;
    }
    if (hayConfig || s.metadata.fromCache) return; // aún no sabemos si existe de verdad
    // Primera vez con esta cuenta en la app de escritorio: ¿hay datos de la web anterior?
    try {
      const n = await contarAntiguo(db, uid);
      if (n.grupos || n.docentes) poner({ fase: 'importar', importable: n });
      else await setDoc(doc(db, ruta(uid, 'escritorio', 'config')), configPorDefecto());
    } catch (e) { fallo(e); }
  }, fallo));
  for (const col of ['docentes', 'grupos'] as const) {
    soltar.push(onSnapshot(collection(db, ruta(uid, COL[col])), { includeMetadataChanges: true }, (s) => {
      pendientes[col] = s.metadata.hasPendingWrites;
      actualizarSinc();
      recibir({ [col]: s.docs.map((d) => d.data()) });
    }, fallo));
  }
}

function fallo(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  console.error(e);
  poner({ error: /permission/i.test(m) ? 'La nube no deja guardar: vuelve a entrar con tu cuenta.' : 'No se ha podido guardar en la nube: ' + m });
}

/** Trae los datos de la web anterior (o empieza de cero) y los guarda en el formato nuevo. */
export async function decidirImportar(traer: boolean) {
  const uid = estado().usuario?.uid;
  if (!uid) return;
  poner({ fase: 'cargando' });
  const datos: Datos = traer ? await importarAntiguo(db, uid) : { config: configPorDefecto(), docentes: [], grupos: [] };
  await subirTodo(uid, datos);
}

async function subirTodo(uid: string, datos: Datos) {
  const lotes = [writeBatch(db)];
  let n = 0;
  const add = (path: string, x: object) => { if (++n % 400 === 0) lotes.push(writeBatch(db)); lotes[lotes.length - 1].set(doc(db, path), x); };
  for (const d of datos.docentes) add(ruta(uid, COL.docentes, d.id), d);
  for (const g of datos.grupos) add(ruta(uid, COL.grupos, g.id), g);
  add(ruta(uid, 'escritorio', 'config'), datos.config); // la última: al llegar, la app se abre
  for (const l of lotes) await l.commit();
}

// ---------- Cuenta ----------

const MENSAJES: Record<string, string> = {
  'auth/invalid-credential': 'El correo o la contraseña no son correctos.',
  'auth/wrong-password': 'La contraseña no es correcta.',
  'auth/user-not-found': 'No hay ninguna cuenta con ese correo.',
  'auth/invalid-email': 'Ese correo no parece válido.',
  'auth/email-already-in-use': 'Ya hay una cuenta con ese correo. Si entrabas con Google, pulsa «He olvidado la contraseña» para crearle una.',
  'auth/weak-password': 'La contraseña tiene que tener al menos 6 caracteres.',
  'auth/too-many-requests': 'Demasiados intentos. Espera un momento y vuelve a probar.',
  'auth/network-request-failed': 'No hay conexión a internet. La primera vez hace falta para entrar.',
  'auth/operation-not-allowed': 'El acceso con correo y contraseña no está activado en Firebase (Authentication › Sign-in method).',
};
const traducir = (e: unknown) => {
  const c = (e as { code?: string })?.code || '';
  return MENSAJES[c] || 'No se ha podido: ' + ((e as Error)?.message || c);
};

export async function entrar(email: string, clave: string): Promise<string> {
  try { await signInWithEmailAndPassword(auth, email.trim(), clave); return ''; } catch (e) { return traducir(e); }
}
export async function crearCuenta(email: string, clave: string): Promise<string> {
  try { await createUserWithEmailAndPassword(auth, email.trim(), clave); return ''; } catch (e) { return traducir(e); }
}
export async function recordar(email: string): Promise<string> {
  try { await sendPasswordResetEmail(auth, email.trim()); return ''; } catch (e) { return traducir(e); }
}

