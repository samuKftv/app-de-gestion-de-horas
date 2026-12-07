// Entrar con la cuenta y, la primera vez, traer los datos de la web anterior.
import { useState } from 'preact/hooks';
import { useEstado } from '../lib/datos.ts';

export function Entrar() {
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [msg, setMsg] = useState<{ t: string; mal: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const hacer = async (que: 'entrar' | 'crear' | 'recordar') => {
    if (!email.trim()) return setMsg({ t: 'Escribe tu correo.', mal: true });
    if (que !== 'recordar' && !clave) return setMsg({ t: 'Escribe la contraseña.', mal: true });
    setOcupado(true);
    setMsg(null);
    const nube = await import('../lib/nube.ts');
    const err = que === 'entrar' ? await nube.entrar(email, clave) : que === 'crear' ? await nube.crearCuenta(email, clave) : await nube.recordar(email);
    setOcupado(false);
    if (err) setMsg({ t: err, mal: true });
    else if (que === 'recordar') setMsg({ t: 'Te he mandado un correo para poner una contraseña nueva. Mira también en correo no deseado.', mal: false });
  };
  return (
    <div class="entrar">
      <form class="caja panel" style={{ padding: '28px' }} onSubmit={(e) => { e.preventDefault(); hacer('entrar'); }}>
        <div class="brand" style={{ padding: 0 }}><span class="logo" aria-hidden="true"><i /><i /><i /><i /></span>Cuadrante Docente</div>
        <h1>Entrar</h1>
        <p class="mut" style={{ margin: 0 }}>Usa la misma cuenta en todos tus ordenadores: los datos se guardan en la nube.</p>
        <label class="campo">Correo<input class="inp" type="email" autocomplete="email" value={email} onInput={(e) => setEmail(e.currentTarget.value)} /></label>
        <label class="campo">Contraseña<input class="inp" type="password" autocomplete="current-password" value={clave} onInput={(e) => setClave(e.currentTarget.value)} /></label>
        {msg && <div class={'msg' + (msg.mal ? ' mal' : '')} role="alert">{msg.t}</div>}
        <button class="btn pri" type="submit" disabled={ocupado}>{ocupado ? 'Un momento…' : 'Entrar'}</button>
        <div class="fila" style={{ justifyContent: 'space-between' }}>
          <button class="btn link" type="button" onClick={() => hacer('crear')} disabled={ocupado}>Crear cuenta</button>
          <button class="btn link" type="button" onClick={() => hacer('recordar')} disabled={ocupado}>He olvidado la contraseña</button>
        </div>
        <p class="mut sm" style={{ margin: 0 }}>Si en la web anterior entrabas con Google, escribe ese correo y pulsa «He olvidado la contraseña»: te llega un correo para ponerle una y verás tus datos de siempre.</p>
      </form>
    </div>
  );
}

export function Importar() {
  const E = useEstado();
  const [ocupado, setOcupado] = useState(false);
  const n = E.importable || { grupos: 0, docentes: 0 };
  const decidir = async (traer: boolean) => {
    setOcupado(true);
    const nube = await import('../lib/nube.ts');
    await nube.decidirImportar(traer);
  };
  return (
    <div class="entrar">
      <div class="caja panel" style={{ padding: '28px', width: 'min(460px,100%)' }}>
        <h1>Tus datos de la web</h1>
        <p style={{ margin: 0 }}>He encontrado lo que tenías en la web anterior: <b>{n.grupos} grupos</b> y <b>{n.docentes} docentes</b>, con sus módulos, fechas y horas.</p>
        <p class="mut sm" style={{ margin: 0 }}>La web anterior sigue igual: aquí se hace una copia en el formato nuevo.</p>
        <button class="btn pri" disabled={ocupado} onClick={() => decidir(true)}>{ocupado ? 'Trayendo…' : 'Traer mis datos'}</button>
        <button class="btn" disabled={ocupado} onClick={() => decidir(false)}>Empezar de cero</button>
      </div>
    </div>
  );
}
