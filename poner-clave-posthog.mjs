// Pone la clave pública de PostHog (phc_…) donde el panel y el alta tienen el marcador 'PON_AQUI_POSTHOG_KEY'.
//
//   node poner-clave-posthog.mjs staging/index.html staging/empezar/index.html
//
// La clave sale de la variable de entorno POSTHOG_KEY o, si no está, del .env del repositorio simpliaspain
// (tres carpetas más arriba de esta copia: proyecto/Claude outputs/panel-repo). Es una clave de cliente,
// pública por diseño (va en el HTML que ve cualquiera, como la de Supabase), pero no se escribe a mano.
// Sin clave, no cambia nada y lo dice: PostHog sigue apagado.
// Guía: entregas/2026-12-03-posthog/GUIA.md del repositorio simpliaspain.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const MARCADOR = 'PON_AQUI_POSTHOG_KEY';
const aqui = dirname(fileURLToPath(import.meta.url));

function claveDelEnv(){
  const env = join(aqui, '..', '..', '..', '.env');
  if (!existsSync(env)) return '';
  const linea = readFileSync(env, 'utf8').split(/\r?\n/).find((l) => /^\s*POSTHOG_KEY\s*=/.test(l));
  return linea ? linea.split('=').slice(1).join('=').trim().replace(/^["']|["']$/g, '') : '';
}

const clave = (process.env.POSTHOG_KEY || claveDelEnv()).trim();
const archivos = process.argv.slice(2);
if (!archivos.length){ console.error('Uso: node poner-clave-posthog.mjs <archivo.html> […]'); process.exit(2); }
if (!/^phc_[A-Za-z0-9]{20,}$/.test(clave)){
  console.log('Sin clave phc_… en POSTHOG_KEY ni en el .env: no se cambia nada (PostHog sigue apagado).');
  process.exit(0);
}
for (const f of archivos){
  const s = readFileSync(f, 'utf8');
  const n = s.split(MARCADOR).length - 1;
  if (!n){ console.log(`${f}: sin marcador (ya tenía la clave o no usa PostHog).`); continue; }
  writeFileSync(f, s.split(MARCADOR).join(clave));
  console.log(`${f}: clave puesta (${n}).`);
}
