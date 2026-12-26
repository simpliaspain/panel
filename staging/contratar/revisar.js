// La pantalla del equipo, sola (revisar.html). La misma está en el panel, en «Contratos»: esta página se quita cuando todos usen aquella.
'use strict';
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname), PANEL = location.pathname.startsWith('/staging') ? '/staging/' : '/';
const main = document.querySelector('#main'), direccion = () => { const q = new URLSearchParams(location.search), id = q.get('id') || ''; return { slug: q.get('c') || '', id: /^[0-9a-f-]{36}$/.test(id) ? id : null }; };
// La sesión es la del panel: misma clave y mismo sitio donde la guarda.
const almacen = {
  getItem: (k) => { try { return localStorage.getItem(k) ?? sessionStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { (localStorage.getItem(k) !== null ? localStorage : sessionStorage).setItem(k, v); } catch { /* sin almacén */ } },
  removeItem: (k) => { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch { /* sin almacén */ } }
};
const sb = LOCAL ? null : window.supabase.createClient('https://gwibsjohvfxasslcrxuq.supabase.co', 'sb_publishable_FAdZnCbOMYQTDJY-5ysSBg_FryJ_Z81',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'simplia-panel-sesion-' + (PANEL === '/' ? 'produccion' : 'staging'), storage: almacen } });
async function rpc(f, args) {
  try {
    if (LOCAL) { const r = await fetch('/rest/v1/rpc/' + f, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) }); return await r.json(); }
    const { data, error } = await sb.rpc(f, args); return error ? { ok: false, motivo: 'red' } : data;
  } catch { return { ok: false, motivo: 'red' }; }
}
async function archivo(ruta) {
  if (LOCAL) return '/cajon/' + ruta;
  try { const { data } = await sb.storage.from('contratacion-docs').createSignedUrl(ruta, 300); return data?.signedUrl || null; } catch { return null; }
}
(async () => {
  if (!LOCAL) {
    const { data } = await sb.auth.getSession();
    if (!data?.session) {
      main.innerHTML = `<div class="eq pant"><h1>Entra en el panel</h1><p class="sub">Entra con tu usuario y vuelve a esta página.</p><div class="pie"><a class="btn" href="${PANEL}" target="_blank" rel="noopener">Abrir el panel</a><button class="btn cl" id="ya">Ya he entrado</button></div></div>`;
      document.querySelector('#ya').onclick = () => location.reload(); return;
    }
  }
  const c = window.montarContratos(document, { slug: direccion().slug, rpc, archivo, borrarArchivos: async (rutas) => { try { await sb.storage.from('contratacion-docs').remove(rutas); } catch { /* se reintenta al abrir la lista */ } }, empresa: (nombre, titulo) => { document.querySelector('#empresa').textContent = nombre; document.title = titulo; },
    ir: (id, slug) => history.pushState(null, '', '?' + [slug && 'c=' + encodeURIComponent(slug), id && 'id=' + id].filter(Boolean).join('&')) });
  const segun = () => { const d = direccion(); return d.id ? c.ver(d.id, '', true) : c.lista(true); };
  window.addEventListener('popstate', segun); segun();
})();
