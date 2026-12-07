import { render } from 'preact';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/600.css';
import '@fontsource/space-grotesk/700.css';
import './estilos.css';
import { App } from './app.tsx';
import { arrancarDemo, poner } from './lib/datos.ts';

// ?demo abre la app con datos inventados, sin cuenta (para probarla).
if (new URLSearchParams(location.search).has('demo')) arrancarDemo();
else import('./lib/nube.ts').then((n) => n.arrancarNube()).catch((e) => poner({ fase: 'error', error: 'No se ha podido arrancar: ' + (e as Error).message }));

render(<App />, document.getElementById('app')!);
