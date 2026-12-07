# Cuadrante Docente · app de escritorio

App para Windows y Mac (Tauri 2 + Preact) para llevar los horarios del profesorado
de la noche, las guardias y el parte de guardias.

## Qué hay

- `src/lib/`: la lógica sin interfaz (horario del centro, calendario del curso,
  cálculo de horas, cambios «solo esta semana / en adelante», nube y copias).
  Se prueba con `npm test`.
- `src/lib/parte.ts`: lee los partes del centro (.docx / .odt) y los rehace para otra semana:
  cambia la fecha, las clases de la noche de tus grupos (según los módulos de cada fecha) y
  a tus docentes en las filas GUARDIA y PERMANENCIA. Quien sustituye a alguien de baja sale
  con el sustituido debajo, entre paréntesis. Lo demás del documento no se toca.
- `src/lib/sincronizar.ts`: lee los partes enteros (mañana, tarde y noche) y propone lo que
  la app no tiene: docentes nuevos, nombres como salen en el parte, sustituciones, fichas
  repetidas, módulos y aulas de los grupos, guardias y permanencias. Nada cambia hasta que
  se aprueba; lo que contradice algo puesto a mano sale sin marcar. Los grupos y docentes
  de la mañana y la tarde quedan «del centro»: para consultar, y el parte no los toca.
- `src/pantallas/`: Semana, Docentes, Grupos, Aulas (ocupadas y libres en cada sesión),
  Parte de guardias (primero revisar y aprobar, luego los partes de la semana) y Ajustes.
- `src-tauri/`: la app de escritorio (ventana, actualizaciones, archivos).

Los datos se guardan en Firebase (Firestore, proyecto `app-de-gestion-de-horas`)
bajo `usuarios/{uid}/escritorio_*`, con copia en el ordenador para trabajar sin internet.
La primera vez, si la cuenta tiene datos de la web anterior, la app ofrece traerlos.

## Probar

```bash
npm install
npm run dev          # en el navegador: http://localhost:1420/?demo (datos inventados, sin cuenta)
npm run tauri dev    # la app de escritorio
npm test
```

## Publicar una versión

1. Cambia `version` en `package.json` (por ejemplo `0.2.0`).
2. Crea y sube la etiqueta `v0.2.0`. GitHub Actions compila Windows y Mac,
   publica la versión en Releases y las apps instaladas se actualizan solas.

Las actualizaciones van firmadas: hace falta el secreto `TAURI_SIGNING_PRIVATE_KEY`
en el repositorio (Settings › Secrets and variables › Actions). Sin él se compila
igual, pero sin actualizaciones automáticas.
