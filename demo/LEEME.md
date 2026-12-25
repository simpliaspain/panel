# Panel de demostración

`panel.simpliaspain.com/demo/` (también `simpliaspain.github.io/panel/demo/`).

Es el **mismo panel de producción** (`index.html`) con los datos de un cliente
inventado, «Coworking Demo». Sirve para enseñarlo en reuniones y para enviarlo
a posibles clientes sin tocar datos reales.

- **No se conecta a ningún servidor.** `demo-datos.js` contesta todas las
  llamadas que el panel haría a Supabase y a n8n. Los datos se generan al abrir
  la página con una semilla fija y con fechas referidas al momento en que se
  abre: siempre parece «de hoy» y siempre salen las mismas personas.
- **Todo se puede pulsar, nada se guarda.** Pausar, mover un lead, marcar como
  no leído, enviar una respuesta… se ve, pero solo en esa pestaña. Tampoco se
  guarda nada en el navegador: **al recargar, todo vuelve a estar como al
  principio**. Varias personas pueden usarla a la vez sin verse entre ellas.
- **No hay cuenta ni «Salir»:** entra directa, sin pedir nada a nadie.
- **Llamar, WhatsApp y Correo no abren nada** (son personas inventadas): sale
  un aviso «Demo: aquí se…». Enviar un correo tampoco manda nada.
- **WhatsApp:** todos tienen nombre, unos 7 de cada 10 con foto, y arriba del
  todo salen primero los que han reservado visita y luego los que han dejado su
  correo, con servicios variados. No hay ejemplos de fricción ni de «sin
  respuesta».
- **Correo e Idealista salen como en el panel real**, con el buzón
  inventado `comercial@coworkingdemo.es`: carpetas, respuestas propuestas
  (editar, guardar, descartar, enviar con 10 s para deshacer), leído y mover,
  «Para el equipo», lo que le falta al asistente (Configuración › General) y
  los mensajes de idealista (copiar y abrir, «¿le has respondido?»).
  Por defecto, el correo a la izquierda y la respuesta a la derecha.
- **Fotos de las personas:** retratos de prueba gratuitos de randomuser.me
  (los carga el navegador de quien mira). Nunca el logo del dominio de quien
  escribe: un dominio inventado podría existir y sacar el de otra empresa.
  Empresas, avisos y boletines salen con su inicial.
- **Números creíbles (21/12):** volumen de un coworking mediano (unas 35-40 personas a la semana), cuota media
  de 270 € y entre 4 y 6 clientes ganados al mes. El retorno del Latido sale en unos 4.000-5.000 € a la semana
  (depende del día en que se abra, porque las fechas van referidas a ese momento) y unos 18.000-20.000 € al mes.
- **Embudo con aire:** solo unas pocas tarjetas por columna (se eligen al
  abrir), para que se vean huecos y se entienda que se pueden mover.
- **En vivo:** unos 2 minutos y medio después de abrir la página entra un
  correo de un cliente nuevo (se ve «Clasificando…», luego «Redactando…» y
  al final la respuesta), y a los 7 minutos un mensaje de idealista.

## Actualizarla cuando cambie el panel

```
node demo/construir.mjs
```

Regenera `demo/index.html` a partir de `index.html` (cambia solo de dónde salen
los datos, el título, la versión, el acceso de «demo» al Correo y a Idealista,
las fotos de quien escribe, la vista del correo y el embudo). Si el panel
empieza a usar una función nueva de Supabase, hay que añadirla en
`demo-datos.js` (objeto `R`); mientras no esté, el panel la trata como «aún no
disponible en el servidor».

## Copias para posibles clientes (21/12/2026)

`panel.simpliaspain.com/grupococo/` es esta misma demo con otra dirección y con «Grupo Coco» abajo en el menú en
vez de «Coworking Demo». Todo lo demás (conversaciones, correo, leads, agenda) es igual que en `/demo/`.

La lista está en `construir.mjs`, constante `CLIENTES` (carpeta → nombre; en un `.mjs` porque no se publica).
Para añadir una: una línea y `node demo/construir.mjs`, que rehace `/demo/` y todas las copias. Para quitarla:
la línea y su carpeta. Nunca escribe encima de una carpeta del panel. Las copias van en la raíz, así que llegan a
`panel.simpliaspain.com` con una versión nueva del panel (como Panel 4, que solo trajo `/grupococo/`).

## Demo de staging con las pantallas de los planes (04/12/2026)

`panel.simpliaspain.com/staging/demo/` (la de producción, `/demo/`, no se toca). Es `staging/index.html` con los
mismos datos inventados de «Coworking Demo» **más** las pantallas de los planes públicos, para enseñarlas en una
llamada de ventas y para la pasada de pruebas del final.

- **Plan y uso:** Individual con 10.000 créditos y el 62 % gastado (6.200), selector de escalones 5.000 / 10.000 / 15.000
  (cambia créditos y precio), tarjetas de Free, Individual, Equipo y A medida, «Puesta en marcha con nosotros» y tres
  facturas de ejemplo (con IVA). Al pulsar «Cambiar a…» o «Gestionar pago y facturas» sale un aviso: no se cobra nada.
- **Conexiones:** Chat de la web (detectado), WhatsApp (conectado), Correo (un buzón; se puede cambiar la contraseña o
  conectar otro, solo en la pestaña), Agenda (apagada, para «Encender la agenda»), Formularios de Meta Ads,
  Conecta tu CRM y Tus clientes (86 cargados; «Subir Excel» revisa de verdad el archivo, pero no guarda).
  Meta Ads y Conecta tu CRM van solo en Equipo: en Individual salen «No va en tu plan» (Meta) o no salen (CRM).
- **Cambiar de plan:** botones «Ver como» abajo a la derecha, o `?plan=equipo` (Equipo, 30.000 créditos, 62 %, con Meta
  Ads sin conectar y HubSpot con el token puesto y sin probar). `?plan=individual` es lo de serie.
- **A medida (18/12):** `?plan=a_medida` (o «A medida» abajo) enseña Conexiones como un cliente A medida: la galería de
  integraciones con buscador, filtros y logos, y cada conexión dentro de su ficha. Individual trae los formularios sin conectar (la entrada nueva) y Equipo,
  el de la web y el de Google Ads funcionando; de los portales, idealista y workin.space con avisos y los demás aún sin ninguno.
- **Chat de la web:** tres conversaciones inventadas.
- **Avisar de un fallo:** el botón de la izquierda abre el formulario; al enviar dice «Gracias» pero no manda nada.
- **Entrada con Google:** `?entrada=1` enseña la pantalla de entrada (con el botón de Google). «Entrar con Google» y
  «Entrar al panel» llevan al panel de la demo sin pedir nada (con Google, a `?google=ok`).
- Nada se guarda ni sale de la pestaña; sin datos de ningún cliente real. La franja naranja de staging no sale.

Cómo se hace: `node demo/construir.mjs staging` (tras cambiar `staging/index.html` o `demo/planes/demo-planes.js`)
genera `staging/demo/index.html` y `staging/demo/demo-datos.js` (el de siempre + `demo/planes/demo-planes.js` + cinco
enganches en el cliente de Supabase de mentira). `demo/demo-datos.js` y `demo/index.html` no cambian.
Si una pantalla nueva llama a otra función de Supabase, se añade en `demo/planes/demo-planes.js` (objeto `R`).
