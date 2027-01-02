<div align="center">

<img src="public/icons/icon-192.png" alt="" width="88" height="88">

# Para el amor de mi vida

**Una aplicación web privada para una pareja: recuerdos, fechas, una app de chat con solicitudes de contacto y listas compartidas, con su propio panel de administración.**

[![CI](https://github.com/Juan-Carlos-Estevez-Vargas/Camila-Sanchez/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/Juan-Carlos-Estevez-Vargas/Camila-Sanchez/actions/workflows/ci.yml)
[![Deploy](https://github.com/Juan-Carlos-Estevez-Vargas/Camila-Sanchez/actions/workflows/deploy.yml/badge.svg?branch=master)](https://github.com/Juan-Carlos-Estevez-Vargas/Camila-Sanchez/actions/workflows/deploy.yml)
[![CodeQL](https://github.com/Juan-Carlos-Estevez-Vargas/Camila-Sanchez/actions/workflows/codeql.yml/badge.svg?branch=master)](https://github.com/Juan-Carlos-Estevez-Vargas/Camila-Sanchez/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/Juan-Carlos-Estevez-Vargas/Camila-Sanchez/badge)](https://scorecard.dev/viewer/?uri=github.com/Juan-Carlos-Estevez-Vargas/Camila-Sanchez)
[![Release](https://img.shields.io/github/v/release/Juan-Carlos-Estevez-Vargas/Camila-Sanchez?sort=semver&color=c2185b)](https://github.com/Juan-Carlos-Estevez-Vargas/Camila-Sanchez/releases)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-c2185b)](LICENSE)
[![Invítame un café en Ko-fi](https://img.shields.io/badge/Ko--fi-Inv%C3%ADtame%20un%20caf%C3%A9-c2185b?logo=kofi&logoColor=white)](https://ko-fi.com/juancarlosestevezvargas)

![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-3ecf8e?logo=supabase&logoColor=white)
![Netlify](https://img.shields.io/badge/Netlify-desplegado-00c7b7?logo=netlify&logoColor=white)
![WCAG 2.2 AA](https://img.shields.io/badge/WCAG-2.2%20AA-6a1b9a)

[**Ver en vivo**](https://camila-sanchez.netlify.app) ·
[Manual de usuario](docs/MANUAL_DE_USUARIO.md) ·
[Arquitectura](docs/ARQUITECTURA.md) ·
[Despliegue](docs/DESPLIEGUE.md)

<img src="docs/capturas/portada.png" alt="Portada de la página: «Para el amor de mi vida», con el contador de días hasta la próxima fecha especial" width="860">

</div>

## Tabla de contenido

- [Descripción](#descripción)
- [Capturas](#capturas)
- [Funcionalidades](#funcionalidades)
- [Tecnologías](#tecnologías)
- [Inicio rápido](#inicio-rápido)
- [Scripts](#scripts)
- [App de celular](#app-de-celular)
- [Arquitectura](#arquitectura)
- [Seguridad y privacidad](#seguridad-y-privacidad)
- [Idiomas](#idiomas)
- [Accesibilidad y SEO](#accesibilidad-y-seo)
- [Legal y privacidad](#legal-y-privacidad)
- [Despliegue y versiones](#despliegue-y-versiones)
- [Documentación](#documentación)
- [Contribuir](#contribuir)
- [Apoyar el proyecto](#apoyar-el-proyecto)
- [Licencia](#licencia)

## Descripción

*Para el amor de mi vida* es una aplicación web progresiva (PWA) hecha a
medida para Camila. La página principal reúne la historia de la pareja:
tiempo juntos, cuentas regresivas a fechas especiales, hitos, una galería de
fotos por año y mes, una carta y sorpresas. Detrás hay un producto completo:
cuentas con roles y permisos, una app de chat (buscar personas, solicitudes,
chats privados con reacciones, edición y vistos), listas de tareas
compartidas (pendiente, en progreso o hecha, a tiempo o con retraso), avisos en la pantalla del celular y un panel para editar todo sin
tocar código.

Funciona en dos modos:

- **Producción**, con Supabase como backend (Postgres con Row Level Security,
  autenticación, almacenamiento privado, tiempo real y Edge Functions).
- **Demo**, sin cuentas ni configuración: todo se guarda en el navegador y dos
  pestañas se comunican entre sí, ideal para probarla en local.

> La primera versión (HTML/JS estático) se conserva en [`legacy/`](legacy/README.md).

## Capturas

| App de chat | Listas compartidas |
| --- | --- |
| <img src="docs/capturas/chat.png" alt="App de chat: bandeja a la izquierda y la conversación con Camila, con un mensaje editado y una reacción" width="420"> | <img src="docs/capturas/listas.png" alt="Lista «Preparar la Navidad» con tareas en progreso, pendientes y hechas, marcadas a tiempo o con días de retraso" width="420"> |
| **Paletas de colores por persona** | **Roles y permisos** |
| <img src="docs/capturas/colores.png" alt="Selector de paletas con vista previa en vivo" width="420"> | <img src="docs/capturas/permisos.png" alt="Matriz de permisos por rol en el panel de administración" width="420"> |
| **Solicitudes de contacto** | **La bandeja en el celular** |
| <img src="docs/capturas/chat-solicitudes.png" alt="Pestaña Solicitudes con una solicitud recibida para aceptar o rechazar" width="420"> | <img src="docs/capturas/movil-bandeja.png" alt="Bandeja de chats en un celular" width="240"> |
| **El reproductor de música (ícono ♪)** | **Buscar y agregar a una playlist** |
| <img src="docs/capturas/musica-nuestra-playlist.png" alt="Panel Música con las pestañas Nuestra playlist, Buscar y Mis playlists, y la lista de canciones de las dedicatorias con sus carátulas" width="420"> | <img src="docs/capturas/musica-buscar.png" alt="Pestaña Buscar con resultados de Ed Sheeran y el menú Agregar a… con las playlists Para el carro y Noches tranquilas" width="420"> |
| **Una playlist propia** | **Mis playlists en el celular** |
| <img src="docs/capturas/musica-playlist.png" alt="Playlist «Para el carro» con Escuchar todo, Aleatorio, Cambiar nombre, Borrar, iconos y canciones con flechas para ordenar" width="420"> | <img src="docs/capturas/musica-movil.png" alt="Mis playlists en un celular: dos tarjetas con carátula, nombre y número de canciones" width="240"> |
| **Una dedicatoria** | **La playlist** |
| <img src="docs/capturas/dedicatoria.png" alt="Dedicatoria «Para mi persona favorita» con el mensaje, tres fotos y cuatro canciones" width="420"> | <img src="docs/capturas/playlist.png" alt="Playlist con todas las canciones de las dedicatorias, botones para reproducir, mezclar e importar" width="420"> |
| **Su cumpleaños: toda la página de fiesta** | **Halloween** |
| <img src="docs/capturas/fecha-cumpleanos.png" alt="Portada con el tema de cumpleaños: colores crema y fucsia, globos flotando y el saludo «¡Feliz cumpleaños, Camila!»" width="420"> | <img src="docs/capturas/fecha-halloween.png" alt="Portada con el tema de Halloween: fondo oscuro, naranja, calabazas y fantasmas flotando y el saludo «¡Feliz Halloween!»" width="420"> |
| **Su ramo de gerberas con la notita** | **El ramo en el celular** |
| <img src="docs/capturas/ramo-cumpleanos.png" alt="Ramo de gerberas de colores envuelto en papel rosado con moño, y al lado la notita «Para Camila» con la invitación, el lugar, la hora, por qué gerberas y la firma" width="420"> | <img src="docs/capturas/ramo-movil.png" alt="El ramo de gerberas en un celular, con el comienzo de la notita debajo" width="240"> |
| **«Tengo algo para ti 💌» en el inicio** | |
| <img src="docs/capturas/para-ti-invitacion.png" alt="Página principal con la tarjeta terracota «Tengo algo para ti» abajo a la derecha y los botones Ábrela y Luego" width="420"> | |
| **«Para ti»: la carta en tarjetas** | **Y el final** |
| <img src="docs/capturas/para-ti-tarjeta.png" alt="Tarjeta terracota con letra a mano crema: «No quiero perderte.», contador 1/6 y la canción Iris de Dean Lewis abajo" width="240"> | <img src="docs/capturas/para-ti-final.png" alt="Última tarjeta: «Te amo, Cami.», un mensaje, la firma de Juan y los botones Verlo otra vez y Escribirle a Juan" width="240"> |
| **«Hasta siempre»: la carta de despedida** | **Y su final** |
| <img src="docs/capturas/despedida-tarjeta.png" alt="Tarjeta terracota con un párrafo a mano: «Te extraño en las cosas pequeñas…», contador 3/9 y la canción Lloro por ti de Enrique Iglesias abajo" width="240"> | <img src="docs/capturas/despedida-final.png" alt="Última tarjeta: «Sé feliz, Cami.», un mensaje de gracias, la firma «Con todo el amor que todavía tengo, Juan» y los botones Leerla otra vez y Volver al inicio" width="240"> |
| **«Tengo algo que decirte» en el inicio** | |
| <img src="docs/capturas/despedida-invitacion.png" alt="Página principal en el celular con la tarjeta terracota «Tengo algo que decirte», «Juan te dejó una última carta» y los botones Ábrela y Luego" width="240"> | |
| **Novedades al actualizar** | **Y el tutorial de lo nuevo** |
| <img src="docs/capturas/novedades.png" alt="Ventana Novedades con la dedicatoria nueva y el botón Ver cómo funciona" width="420"> | <img src="docs/capturas/novedades-tutorial.png" alt="El tutorial de las dedicatorias empieza con la presentación de la novedad" width="420"> |

<p align="center">
  <img src="docs/capturas/movil-chat.png" alt="Conversación a pantalla completa en un celular" width="240"><br>
  <sub>Diseño adaptable: la misma app en el celular, instalable con su ícono (ver <a href="#app-de-celular">App de celular</a>).</sub>
</p>

## Funcionalidades

| Área | Ruta | Acceso |
| --- | --- | --- |
| Página principal: portada, tiempo juntos (quieto en el día del final si la relación terminó), cuentas regresivas, notas, hitos, galería por año/mes, carta y frases | `/` | Pública o con `site.view` |
| Cajita de mensajes: notitas que se abren como una carta y las sorpresas recibidas, guardadas | `/mensajes` | `notes.send` |
| App de chat a pantalla completa: buscar personas, solicitudes de contacto, chats privados, fotos, stickers, responder, reacciones (en el celular, manteniendo pulsado el mensaje), editar y borrar, «escribiendo…», en línea, vistos (✓ ✓✓), buscar mensajes, fijar, silenciar, archivar y bloquear | `/chat` | `chat.use` |
| Listas compartidas como tareas: pendiente, en progreso o hecha, si se hizo a tiempo o con cuántos días de retraso, subtareas, materiales, fotos, fechas y responsables, en vivo | `/listas` | `lists.use` |
| Dedicatorias para alguien o para todos: un mensaje, fotos y canciones. Todas las canciones forman una playlist que suena dentro de la app, se exporta (`.m3u8`, cola de YouTube, enlaces de Spotify o texto) y se le importan canciones pegando enlaces o abriendo un `.m3u` | `/dedicatorias` y `/dedicatorias/playlist` | `dedications.use` |
| Reproductor de música: el ícono ♪ de la portada abre un panel con **Nuestra playlist** (todas las canciones de las dedicatorias y la canción de fondo), un **buscador** de canciones (YouTube con clave gratuita; si no, vistas previas de 30 s de iTunes) o de enlaces pegados, y **Mis playlists** propias y privadas para crear, ordenar y escuchar. Todo suena en el reproductor flotante de siempre | Ícono ♪ en `/` | `dedications.use` (sin cuenta, el ♪ sólo pone la canción de fondo) |
| «Para ti»: carta a pantalla completa en tarjetas («No quiero perderte…») que se pasan tocando o deslizando, con «Iris» de Dean Lewis de fondo y un «Te amo» al final | `/para-ti` | Pública (fuera de buscadores) |
| «Hasta siempre»: la carta de despedida, en nueve tarjetas con párrafos a mano, con «Lloro por ti» de Enrique Iglesias de fondo y un «Sé feliz, Cami.» al final. En el inicio sale la tarjeta «Tengo algo que decirte» hasta que se abre, sólo mientras la relación esté terminada | `/despedida` | Pública (fuera de buscadores) |
| Perfil: nombre, foto o icono, frase y cumpleaños (dentro de Mi cuenta) | `/cuenta/perfil` | Cualquier cuenta |
| Mis colores: cada persona elige su paleta sin cambiársela a nadie (dentro de Mi cuenta) | `/cuenta/colores` | Cualquier cuenta |
| Mi cuenta: menú a la izquierda (en el celular, pestañas arriba) con Mi perfil, Mis colores, Idioma, App y avisos, Seguridad (contraseña, verificación en dos pasos opcional y sesiones) y Privacidad; la opción elegida se abre en el centro | `/cuenta/*` | Cualquier cuenta |
| Panel de contenido: fotos, textos y animaciones, hitos, fechas y sorpresas (cada sorpresa se prepara para una persona: sólo ella la ve, nunca quien la creó) | `/panel` | Editora y super admin |
| Super admin: usuarios, invitaciones por enlace o QR, roles y permisos, apariencia, secciones, ajustes y auditoría. La auditoría tiene dos pestañas: **Cambios** (quién creó, cambió o borró qué; abre en el mes actual, con filtros por mes o todo el historial, sección, acción y persona, orden y paginación) y **Actividad** (cuándo entra cada persona, qué secciones mira, cuánto tiempo y desde qué dispositivo; filtros por mes y persona). Sin contenido de mensajes ni teclas, y sin aviso a nadie dentro de la app | `/super` | Super admin |
| App de celular instalable (Android, iPhone y computador): ícono, pantalla completa, atajos, sin conexión y aviso de versión nueva | `/app` | Pública |
| Avisos push en el celular: chat, notitas, sorpresas y listas | — | Quien los active |
| Fechas especiales: en su cumpleaños, el aniversario, San Valentín, Amor y Amistad, Halloween, Navidad y Año Nuevo toda la app cambia de tema el día completo (colores, emojis, saludo, franja de fiesta y música suave que se apaga con 🔊). Se configuran y se previsualizan en **Super → Apariencia** | Todas | Todos (configura `theme.manage`) |
| Ramo de flores en cada fecha especial: una animación le revela un ramo elegido por su significado (gerberas en su cumpleaños) con una notita de invitación, desde la víspera a las 9 p. m.; hasta el final del día queda el botón 💐 para volver a abrirlo y cada apertura sale en **Auditoría → Actividad**. Sin aviso en las novedades | Todas (menos el chat y las cartas) | Su destinataria (configura `theme.manage`) |
| Tutorial guiado según la página y los permisos de cada cuenta | Todas | Todos |
| Novedades de cada versión: al actualizar se ve qué cambió y, si hay una función nueva, «Ver cómo funciona» lleva a su página con el tutorial. También en **✨ Novedades** del pie | Todas | Cualquier cuenta |
| Idiomas: español, inglés y portugués. La app arranca en el idioma del dispositivo y se cambia con 🌐 en la cabecera, el pie o **Mi cuenta** | Todas | Todos |
| Legal: privacidad, términos, cookies, cobros y licencias; aviso de cookies y aceptación de términos | `/legal` | Pública |
| Botón opcional «Invítame un café», destacado en la cabecera y en el pie (donación voluntaria por un enlace externo) | Cabecera y pie | Todos, si `VITE_DONATION_URL` tiene valor |

**«Para ti» 💌.** En `/para-ti` hay una carta a pantalla completa para
Camila. (La tarjeta del inicio ahora anuncia la carta más reciente, la de
despedida: ver «Hasta siempre» abajo.) La carta tiene una portada («Para ti, Cami» y **Ábrelo**), seis tarjetas que alternan
terracota y crema con letra a mano («No quiero perderte.», «No quiero dejar de
escuchar tus cosas.»…) y una última con «Te amo, Cami.», un mensaje y la firma.
Se pasa tocando a la derecha (a la izquierda vuelve), deslizando o con las
flechas del teclado. El toque de **Ábrelo** hace sonar «Iris» de Dean Lewis
(YouTube sin cookies, en bucle) en una tarjetita abajo con su botón para pausar;
al sonar se pausa cualquier otra música de la app y en esa página no salen la
música de las fechas especiales, el aviso de instalar ni las novedades. La
letra (Caveat Brush) se sirve desde el propio sitio, así que no sale nada hacia
Google. Respeta «Reducir animaciones», está en los tres idiomas y no aparece en
buscadores ([diagrama](docs/DIAGRAMAS.md#carta-para-ti)).

**«Hasta siempre» 💌.** En `/despedida` está la carta de despedida de Juan, con
el mismo diseño y la misma página que «Para ti» (`ForYouPage` con
`letter="goodbye"`). Mientras la relación esté terminada
(`site_settings.relationship_end`), al abrir el inicio, a los pocos segundos sale abajo la
tarjeta terracota «Tengo algo que decirte» («Juan te dejó una última carta»)
con **Ábrela** y **Luego**; deja de salir en ese navegador cuando la carta se
abre (`goodbye-seen`). Tiene una portada («Para ti, Cami» y **Ábrela**), nueve
tarjetas con párrafos enteros en letra a mano un poco más pequeña, y un final
con «Sé feliz, Cami.», un mensaje de gracias, la firma «Con todo el amor que
todavía tengo, Juan» y los botones **Leerla otra vez** y **Volver al inicio**.
Suena «Lloro por ti» de Enrique Iglesias en bucle, con las mismas reglas que
«Iris». Para cambiar la canción basta con cambiar `GOODBYE_SONG` en
`src/domain/forYou.ts`; los textos están en `goodbye` de cada idioma
([diagrama](docs/DIAGRAMAS.md#carta-hasta-siempre)).

**Dedicatorias y playlist.** Cada dedicatoria es una carta con emoji,
mensaje, hasta 12 fotos y hasta 50 canciones. Quien la escribe ve quién ya la
abrió y cuándo (y quién todavía no). Una canción puede ser un enlace
de YouTube o Spotify, cualquier enlace `https` o un audio subido (MP3, M4A,
OGG, WAV, FLAC…, hasta 20 MB). El reproductor queda abajo y sigue sonando al
cambiar de página; pasa sola a la siguiente en YouTube y en los audios
(Spotify no avisa cuándo termina una canción, así que ahí se usa ⏭). Al
sonar la playlist se pausa la música de fondo de la portada. Para llevarla a
otra app: `.m3u8` (VLC, Winamp, Kodi, o TuneMyMusic/Soundiiz para pasarla a otro servicio), la cola de YouTube
(`watch_videos`, hasta 50), los enlaces de Spotify para pegarlos con Ctrl+V en
una playlist de Spotify, o la lista en texto. Para traer canciones: pegar
enlaces (uno por línea, con «Artista - Título» si se quiere) o abrir un
`.m3u`/`.m3u8` ([diagramas](docs/DIAGRAMAS.md#dedicatorias-y-playlist)).

**Reproductor de música 🎵.** El ícono ♪ abajo a la izquierda de la portada
abre el reproductor de música (con cuenta; sin cuenta sigue poniendo o
pausando la canción de fondo). Tiene tres pestañas: **Nuestra playlist**, con
todas las canciones de las dedicatorias y la canción de fondo de la portada;
**Buscar**, para encontrar canciones por nombre o artista o pegar un enlace de
YouTube o Spotify, escucharlas al instante y sumarlas con **＋** a una playlist;
y **Mis playlists**, donde cada persona arma las suyas (nombre, icono, orden
con ↑↓, quitar canciones y borrar), que sólo ve ella y se sincronizan entre su
celular y su computador. El buscador es la Edge Function `music-search`: con
el secreto `YOUTUBE_API_KEY` (YouTube Data API v3, gratis, unas 100 búsquedas
al día) trae canciones completas de YouTube; sin él, o si se acaba la cuota del
día, usa la API pública de iTunes (sin clave), que da la carátula y una vista
previa de 30 segundos; el aviso dice por qué (falta la clave, se acabó la
cuota o YouTube falló) y cada vista previa trae **▶ Completa en YouTube ↗**.
Para que la cuota rinda, cada búsqueda de YouTube se guarda 7 días en
`music_search_cache` (sólo el SHA-256 del texto, sin quién buscó; nadie la lee
desde el navegador), así repetirla no gasta cuota. Lo que cada quien buscó y
la cola del reproductor son sólo suyos: si en el mismo celular entra otra
cuenta, no los ve (antes la última búsqueda quedaba a la vista). Lo que se elige suena en el mismo reproductor flotante de las
dedicatorias, y su «De «Mi playlist»» vuelve a abrir el panel. Si la canción de fondo
(**Super → Ajustes**) es un enlace de YouTube o Spotify, también suena en ese
reproductor (antes el ♪ no hacía nada con esos enlaces). En una fecha
especial con música, el ♪ se corre al lado del botón 🔊
([diagramas](docs/DIAGRAMAS.md#reproductor-de-música),
[configurar YouTube](docs/DESPLIEGUE.md#buscador-de-canciones-con-youtube-opcional)).

**Fechas especiales.** Ese día, de medianoche a medianoche en la hora del
teléfono de quien mira, toda la app se viste de fiesta para todos: colores
propios de la fecha (también por encima de los colores que cada persona eligió),
emojis de fondo del día, una lluvia de bienvenida, el saludo grande en la
portada («¡Feliz cumpleaños, Camila!») y una franja bajo la cabecera en las
demás páginas. Además, cada fecha trae su escena animada en todas las páginas
(menos el chat): una guirnalda bajo la cabecera (calaveras y calabazas,
luces de Navidad que parpadean, banderines de cumpleaños), cosas que caen
(nieve, hojas, pétalos, confeti), que vuelan (murciélagos, la bruja, el
trineo, estrellas fugaces), que cuelgan de un hilo (arañas, campanas, globos),
telarañas, fuegos artificiales en Año Nuevo y una fila en el suelo (tumbas y
calaveras, árboles y muñecos de nieve, regalos). El fondo, la cabecera, las
tarjetas, los botones y los títulos también se visten: luna llena en Halloween,
cabecera de bastón de caramelo y nieve en Navidad, confeti y arcoíris en el
cumpleaños, cielo estrellado en Año Nuevo. Con «Reducir animaciones» sólo queda
la decoración quieta. Las fechas son 🎂 su cumpleaños, 💍 el aniversario (con la fecha
en que empezó todo), 💘 San Valentín, 💛 Amor y Amistad (tercer sábado de
septiembre), 🎃 Halloween, 🎄 Navidad (24 y 25) y 🎆 Año Nuevo (31 y 1); si
coinciden dos, gana el cumpleaños. En **Super → Apariencia → Fechas especiales**
se escribe su nombre y su fecha de cumpleaños (o se toma del perfil de su
cuenta), se apaga cualquier fecha o todas, y **Ver cómo se ve** muestra cada
tema ya mismo en esa pestaña (`/?tema=halloween`, se quita con *Quitar vista
previa*). Apenas se cambia algo, abajo queda fija la barra **Tienes cambios
sin guardar** con **Guardar cambios** y **Descartar** (y el navegador avisa si
se cierra la pestaña sin guardar). Se guarda dentro de `site_settings.effects`, así que no necesita
migración ([diagramas](docs/DIAGRAMAS.md#temas-de-fechas-especiales)).

**Música en las fechas especiales.** Cada fecha suena con una música suave de
fondo, tocada en el navegador como cajita musical (Web Audio, sin archivos):
un vals de misterio en Halloween, «Noche de paz» con campanitas en Navidad,
«Cumpleaños feliz» en su cumpleaños, «Auld Lang Syne» en Año Nuevo y melodías
propias en el aniversario, San Valentín y Amor y Amistad. Las melodías son
originales o de dominio público. Como los navegadores no dejan sonar nada solo,
empieza con el primer toque en la página; al llegar sale un aviso que dice cómo
apagarla, y abajo a la izquierda queda el botón 🔊/🔇 (apagarla vale ese día en
ese navegador). Se pausa si empieza la playlist y no suena en el chat. En
**Super → Apariencia → Fechas especiales** se apaga la música o se ponen
canciones propias por fecha (enlaces de YouTube o de archivos de audio, uno por
línea), por ejemplo la serenata del cumpleaños; para eso hay accesos para
buscar en YouTube «Hasta dónde te quiero» y «Sabes una cosa» de la Rondalla de
Roldanillo. Mientras no se guarden otras, en el cumpleaños suena «El color de
tus ojos» (Banda MS) desde su video de YouTube. El repositorio no guarda música
con derechos de autor: esas canciones suenan desde YouTube
([diagramas](docs/DIAGRAMAS.md#música-de-las-fechas-especiales)).

**Ramo de flores en cada fecha especial 💐.** Desde la noche anterior (a las
9 p. m., se cambia en Apariencia) hasta las 11:59 p. m. del día, al entrar, a ella le
sale una animación a pantalla completa: un brillo con «Tengo algo para ti…»,
sube un ramo envuelto en papel, se dibujan los tallos, brotan las hojas, cada
flor se abre a su turno entre pétalos que caen, y aparece una notita con una
invitación pícara de Juan («Te espero en… Ponte linda, lleva tu mejor actitud y
déjate atender en todos los aspectos… 😏», con el lugar, la hora y su nombre en negrita), el lugar y la hora, por qué esas
flores y la firma. Las flores van por su significado: 🎂 gerberas (alegría) en
su cumpleaños, peonías (amor que dura) en el aniversario, rosas rojas (amor
apasionado) en San Valentín, girasoles (lealtad y admiración) en Amor y
Amistad, dalias (misterio y compromiso) en Halloween, flores de Nochebuena en
Navidad y tulipanes (nuevos comienzos) en Año Nuevo. Las flores están dibujadas
en SVG, sin imágenes. Se abre sola una vez por fecha y por navegador (la
víspera la nota dice «mañana cumples años» y «Mañana, 9:00 a. m.»), y hasta el
final del día queda el botón **💐 Tu ramo** arriba a la derecha para volver a abrirlo.
Cada apertura (sola o con el botón, y cuánto tiempo lo miró) queda en
**Auditoría → Actividad → 💐 Ramos de flores**. En **Super → Apariencia →
Fechas especiales → 💐 Ramo de flores** se enciende, se elige para quién es (si
no, para quien no edita la Apariencia), la firma, desde qué hora de la víspera
lo puede ver (o sólo el día), y en cada fecha el lugar, la
hora y un mensaje propio (con `{lugar}`, `{hora}` y `{nombre}`); **Ver el
ramo** lo muestra ya mismo. El lugar y el mensaje van en la tabla
`bouquet_notes` (migración 031), que no se lee sin iniciar sesión. Es sorpresa:
no sale en las novedades ([diagramas](docs/DIAGRAMAS.md#ramo-de-flores-de-cada-fecha)).

**Ventana del cumpleaños.** Ese día, al abrir la página sale una vez una
ventana con el saludo y el mensaje («Te amo demasiado 💖 ¡Feliz cumpleaños, mi
reina! 👑», se cambia en Apariencia → *Mensaje de la ventana de cumpleaños*).
Su botón *Abrir mi regalo 🎁* es también el toque que hace sonar la música.
Si a ella le sale el ramo de gerberas, la ventana espera a que lo cierre.

<p align="center">
  <img src="docs/capturas/fecha-musica.png" alt="Halloween con el aviso «Hoy suena música suave por Halloween» y los botones ¡Que suene! y Apagar música, y el botón de silencio abajo a la izquierda" width="640">
</p>

**Volvimos 💞.** El 21 de diciembre de 2026 se reanudó la cuenta de novios: la
migración `…1221000100_relationship_resume` quita la fecha de fin, así que el
contador vuelve a sumar cada segundo desde el 31 de mayo de 2025, la portada
dice otra vez «juntos desde…», el aniversario se celebra de nuevo y vuelven
«Y contando…» y «Navidad juntos». La tarjeta «Tengo algo que decirte» del
inicio sólo sale mientras la relación esté terminada; la carta sigue en
`/despedida` por si se quiere releer.

**Fin de la relación.** Entre el 31 de octubre y el 21 de diciembre de 2026 la
relación estuvo terminada, y la app lo reflejó con respeto: el contador de tiempo juntos se queda quieto en ese
día (518 días, 17 meses) en vez de seguir sumando, la portada dice «Del 31 de
mayo de 2025 al 31 de octubre de 2026» y el aniversario deja de celebrarse
(ni tema del día ni cuenta regresiva). También se ocultan el subtítulo del
contador («Y contando…») y las fechas marcadas **Sólo mientras estemos juntos**
en **Panel → Fechas** (como «Navidad juntos»); vuelven solas si se quita la
fecha del final, igual que el contador. El cumpleaños y las demás fechas siguen
igual, y no se borra nada: fotos, dedicatorias, chat, notitas y listas se
quedan como estaban. La fecha está en **Super → Ajustes del sitio → Fecha en que
terminó** (`site_settings.relationship_end`); si se deja vacía, todo vuelve a
como estaba ([diagramas](docs/DIAGRAMAS.md#fin-de-la-relación)).

**Verificación en dos pasos (opcional).** Cada persona decide si la usa: en
**Mi cuenta** pulsa *Activar*, escanea el QR con una app de autenticación
(Google Authenticator, Microsoft Authenticator, 1Password…) y escribe el primer
código. Desde ahí, después de la contraseña o del enlace, la app pide el código
de 6 dígitos, también en los demás dispositivos donde ya tenía la sesión
abierta. Se quita con un código de la app; si alguien pierde el celular, quien
gestiona cuentas se la quita con 📵 en **Super → Usuarios**. Usa la MFA (TOTP)
de Supabase Auth y la base de datos no entrega nada hasta escribir el código
([diagramas](docs/DIAGRAMAS.md#verificación-en-dos-pasos)).

**Fotos optimizadas en el navegador.** Cada imagen pasa por un *pool* de Web
Workers con `OffscreenCanvas`: corrige la orientación EXIF, elimina metadatos
(GPS incluido), la reescala con el filtro de alta calidad del navegador
(`resizeQuality: "high"`), le aplica un toque de nitidez (*unsharp mask*) y la
codifica en WebP (JPEG como respaldo) buscando la mejor calidad que quepa en su
tamaño: hasta 2560 px y ~1,2 MB en el álbum, 2048 px y ~700 KB en chat, listas
y dedicatorias, con miniaturas de 640 px. La carga masiva acepta carpetas
completas (hasta 1000 fotos por tanda), ubica cada foto en el mes en que se
tomó, salta duplicados con una huella SHA-256, avisa de las fotos de baja
resolución y permite reintentar las que fallen. Cualquier foto del álbum o de
una dedicatoria se puede **cambiar** por otra sin perder su mensaje, su fecha ni
su lugar.

Dentro de cada mes las fotos siguen el orden que se elige en el panel (↑ ↓ o
arrastrando), aunque sean de días distintos; la fecha sólo decide el mes. El
cambio se ve al instante y los clics seguidos se guardan en cola, sin que la
foto "salte" de vuelta a su sitio.

**Videos en todo lado.** Donde se sube una foto (álbum y carga masiva, chat,
tareas de las listas y dedicatorias) también se puede subir un video. Antes de
subirlo, el navegador lo optimiza con [Mediabunny](https://mediabunny.dev)
(WebCodecs): lo baja a 720p y 30 cuadros por segundo con un bitrate que se
ajusta a la duración, lo guarda en MP4 (H.264 + AAC/Opus, o WebM con VP9 si el
navegador no tiene H.264), le quita los metadatos (ubicación incluida) y saca
una portada en WebP que hace de miniatura. Un video de 1080p a 60 fps de 9 MB
queda en ~2 MB. Cada video puede durar hasta unos 5 minutos y pesar como mucho
45 MB ya optimizado. Si el navegador no tiene WebCodecs, se sube tal cual
cuando ya es un MP4/WebM liviano. Se reconoce por la extensión de la ruta
(`.mp4` / `.webm`), así que no hizo falta cambiar las tablas; la migración
`20261208000100_videos.sql` amplía los buckets (50 MB, `video/mp4` y
`video/webm`) y las reglas de rutas, y el aviso del chat dice «🎥 Video». La
foto de perfil sigue siendo sólo foto
([diagramas](docs/DIAGRAMAS.md#subida-de-videos)).

**Fotos que cargan rápido.** El service worker guarda cada foto en el
dispositivo y la entrega mientras llega; al abrir la app se pintan con las
URLs ya guardadas mientras se firman las nuevas, y en el visor se ve la
miniatura al instante hasta que baja la foto grande
([diagrama](docs/DIAGRAMAS.md#carga-rápida-de-las-fotos)).

## Tecnologías

| Capa | Tecnología |
| --- | --- |
| Interfaz | React 19, TypeScript estricto, React Router 7 |
| Estilos | SCSS con módulos de Sass (`@use`/`@forward`), BEM y CSS Modules |
| Build y pruebas | Vite 8, Vitest, ESLint |
| Backend | Supabase: Postgres con RLS, Auth (PKCE), Storage privado, Realtime y Edge Functions en Deno |
| App de celular | PWA: manifiesto, service worker con precarga y actualización, `beforeinstallprompt`; Trusted Web Activity opcional para Google Play |
| Avisos | Web Push (VAPID), service worker, `pg_net` y Supabase Vault |
| Calidad | Pruebas de RLS sobre PGlite, `npm audit`, Dependabot, CodeQL, OpenSSF Scorecard, acciones fijadas por SHA |
| Publicación | Netlify (web) y GitHub Actions (migraciones, funciones y releases) |

## Inicio rápido

Requisitos: **Node.js 20 o superior** (CI y Netlify usan Node 22).

```bash
git clone https://github.com/Juan-Carlos-Estevez-Vargas/Camila-Sanchez.git
cd Camila-Sanchez
npm install
npm run dev
```

Sin variables de entorno la app arranca en **modo demo**. Abre dos ventanas
para probar el chat y las notificaciones entre cuentas.

| Cuenta demo | Contraseña | Rol |
| --- | --- | --- |
| `juan@demo.local` | `demo1234` | Super administrador |
| `camila@demo.local` | `demo1234` | Editora |
| `valentina@demo.local` | `demo1234` | Invitada (le pide chatear a Juan) |

Para conectarla a un proyecto de Supabase, copia `.env.example` a
`.env.local` y completa los valores. La guía completa está en
[docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo (modo demo si no hay `.env.local`) |
| `npm run check` | Typecheck, lint y pruebas, lo mismo que exige CI |
| `npm run build` | Compilación de producción en `dist/` |
| `npm run preview` | Sirve la compilación de producción en local |
| `npm run security` | Busca secretos en el repo y su historial, y revisa las dependencias de la app y de las Edge Functions |
| `npm run db:setup-sql` | Regenera `supabase/setup.sql` a partir de las migraciones |
| `npm run release:preview` | Muestra la versión y las notas del próximo release |

## App de celular

La app se instala en el celular como cualquier otra, sin tiendas y gratis:
**Descargar la app** (`/app`, enlazada en el pie, en **Mi cuenta** y en un
aviso del celular) detecta el dispositivo y muestra el botón **Instalar la
app** (Android, Chrome y Edge) o los pasos de **Compartir → Agregar a inicio**
(iPhone). Desde el computador, un QR la abre en el celular.

<p align="center">
  <img src="docs/capturas/app-iphone.png" alt="Página Descarga la app en un iPhone, con los pasos Compartir y Agregar a inicio" width="240">
  <img src="docs/capturas/app-aviso.png" alt="Aviso «Instala la app en tu celular» abajo en la página principal" width="240">
</p>

| Instalada | Cómo |
| --- | --- |
| Ícono, pantalla completa y atajos a Chat, Cajita y Listas | `manifest.webmanifest` |
| Abre sin conexión | El service worker precarga todo el JS/CSS del build (lista y versión las escribe el build en `sw.js`) |
| «✨ Hay una versión nueva — Actualizar» | El service worker nuevo espera hasta que la persona lo pide |
| Avisos con la app cerrada (también en iPhone) | Web Push |
| Google Play (opcional) | Trusted Web Activity con PWABuilder + `/.well-known/assetlinks.json` generado por el build |

Todo el detalle, cómo probarlo y cómo publicarla en Google Play:
[docs/APP_CELULAR.md](docs/APP_CELULAR.md).

## Arquitectura

```
src/
  app/        armazón: rutas, cabecera, pie de página, manejo de errores
  core/       configuración, validación, errores, EventBus, SEO
  domain/     reglas puras: tipos, permisos (RBAC), fechas, paletas, chat, listas
  data/       puerto Backend y adaptadores (Supabase | demo)
  services/   cola de tareas, pipeline de imágenes (workers), notificaciones
  state/      contextos: backend, auth, contenido, tema, notificaciones
  ui/         componentes reutilizables
  features/   site · auth · admin · super · messages · chat · lists · dedications · music · player · tour
  i18n/       idiomas: diccionarios tipados (es, en, pt), detección y selector
  styles/     sistema de diseño en SCSS
supabase/
  migrations/ esquema, RLS, triggers de auditoría y avisos, buckets privados
  functions/  admin-users · redeem-invite · send-push · music-search
  tests/      pruebas de RLS sobre PGlite
```

- **Puertos y adaptadores:** la interfaz sólo conoce `Backend`
  (`src/data/ports.ts`); Supabase y el modo demo son implementaciones
  intercambiables.
- **Registry/Strategy:** cada tipo de sección registra su renderizador y su
  editor; agregar uno nuevo no toca el resto.
- **Observer:** `SiteContentStore` (con `useSyncExternalStore`) se refresca
  por colección cuando llega un cambio en tiempo real.
- **Fachada:** `PhotoUploader` orquesta workers, cola y almacenamiento.
- **Carga por ruta:** los estilos y el código de cada funcionalidad se
  descargan sólo cuando se visitan.

El detalle, con las decisiones y dónde tocar para cambiar algo, está en el
[manual de arquitectura](docs/ARQUITECTURA.md) y en los
[diagramas](docs/DIAGRAMAS.md).

## Seguridad y privacidad

La seguridad vive en la base de datos, no en el navegador.

- Row Level Security en todas las tablas y permisos resueltos en SQL
  (`has_permission`); triggers impiden escalar privilegios o quedarse sin
  super administrador.
- Registro público desactivado: sólo se entra con una cuenta creada por el
  administrador o con una **invitación de un solo uso** (token de 256 bits,
  guardado sólo como SHA-256 y enviado en el `#fragmento` de la URL).
- Fotos en buckets **privados** servidas con URLs firmadas; la clave
  `service_role` sólo existe dentro de las Edge Functions.
- **Verificación en dos pasos opcional** por persona (TOTP de Supabase Auth).
  Para quien la activa, una sesión sin el código (aal1) no recibe nada:
  `check_request()` corta cada petición a la API (también las funciones `rpc`)
  y una política RLS restrictiva en cada tabla y en Storage cubre Realtime y
  los archivos ([diagrama](docs/DIAGRAMAS.md#verificación-en-dos-pasos)).
- Sesiones con PKCE, tokens de 1 hora con rotación de tokens de refresco,
  cierre de sesión en todos los dispositivos y recuperación de contraseña sin
  revelar qué correos existen.
- Cabeceras estrictas en producción: Content-Security-Policy, HSTS,
  `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP y CORP.
- Sorpresas privadas: cada una tiene destinataria (`recipient_id`) y RLS hace
  que sólo esa persona la vea y reciba el aviso; quien la creó la gestiona en
  su panel, pero nunca le sale en la página. Lo recibido se queda guardado en
  la Cajita → Recibidas, aunque ya se haya visto o vencido.
- Nadie reescribe desde el navegador quién creó una fila ni cuándo (fotos,
  sorpresas, reacciones, tareas, notitas, avisos).
- Límites de velocidad en la base (chat, notitas, sorpresas, listas,
  invitaciones…) y en las Edge Functions: `redeem-invite`, la única pública,
  frena a cada IP (guardada como HMAC, nunca en claro) que pase de 30
  consultas o 5 intentos de crear cuenta cada 10 minutos.
- CAPTCHA opcional con Cloudflare Turnstile al entrar, recuperar la
  contraseña y canjear una invitación; se enciende con dos claves
  ([pasos](docs/DESPLIEGUE.md#captcha-contra-bots-opcional)).
- CI busca claves secretas en el repo, en todo el historial de git y en el
  build publicado; el build se niega a compilar si una variable `VITE_*` trae
  la `service_role`. `npm audit` revisa la app y también los paquetes `npm:`
  de las Edge Functions; Dependabot propone las actualizaciones. En cada PR,
  CI también revisa que las migraciones nuevas vayan después de las ya
  fusionadas (si no, `supabase db push` las rechaza al desplegar).

Cobertura punto por punto del OWASP Top 10, del API Security Top 10 y de la
[lista de verificación](docs/SEGURIDAD_OWASP.md#lista-de-verificación)
(API keys, secretos, RLS, cifrado, cookies, contraseñas, bots, archivos,
HTTPS…) en [docs/SEGURIDAD_OWASP.md](docs/SEGURIDAD_OWASP.md). Para reportar una
vulnerabilidad, sigue la [política de seguridad](SECURITY.md).

## Idiomas

La app está en **español**, **inglés** y **portugués**, sin librerías extra:

- **Arranca en el idioma del dispositivo** (`navigator.languages`): `pt-BR`
  abre en portugués, `en-GB` en inglés y cualquier otro en español.
- **Se cambia con 🌐** en la cabecera (siempre a la vista, junto al café, el
  tutorial, los avisos y la foto de la cuenta), en el pie o en **Mi cuenta**. La
  elección se recuerda en el navegador (`app:lang`) y se refleja en
  `<html lang>` y en los metadatos SEO.
- **Diccionarios tipados** en `src/i18n/messages/<idioma>/`: el español es la
  fuente y define el tipo, así que TypeScript (y una prueba) exigen que cada
  traducción tenga las mismas claves. El español va en el paquete principal;
  inglés y portugués se descargan sólo si alguien los usa.
- **Fechas y números** con `Intl` en el idioma activo.
- **Errores del servidor:** la base de datos y las Edge Functions responden en
  español; los mensajes conocidos se muestran traducidos (`core/errors.ts`).
- **Legales:** el texto en español es el que vale; las versiones en inglés y
  portugués son traducciones de cortesía y lo dicen arriba.
- **Contenido de la página traducible:** el título, las secciones, la carta,
  los hitos y las fechas se escriben en español y, en el panel, cada editor
  tiene pestañas **Español (original) · English · Português** para escribir
  su traducción (con un contador `3/5` de lo traducido). Lo que no se traduce
  se muestra en español. Se guarda en la columna `translations` de cada fila
  (`src/domain/contentTranslations.ts`).
- Lo que escribe cada persona en el día a día (notitas, mensajes, listas,
  pies de foto) no se traduce.

Para agregar un idioma: crea `src/i18n/messages/<código>/` copiando `en/`,
suma una fila en `src/i18n/locales.ts` y su cargador en `src/i18n/store.ts`.
Más detalle en el [manual de arquitectura](docs/ARQUITECTURA.md#idiomas).

## Accesibilidad y SEO

- Pensada para cumplir **WCAG 2.2 AA**: enlace para saltar al contenido, foco
  visible, navegación por teclado, contraste revisado y respeto a
  *reducir movimiento*.
- Metadatos por ruta (título, descripción, canónica, Open Graph, Twitter Card
  y JSON-LD), `robots.txt` y `sitemap.xml` generados en el build. Las zonas
  privadas son siempre `noindex` y `VITE_SEO_INDEX=false` apaga la indexación.

Más en [docs/ACCESIBILIDAD.md](docs/ACCESIBILIDAD.md).

## Legal y privacidad

> Los textos legales son **plantillas** para una app privada, gratuita y sin
> publicidad usada en Colombia; no son asesoría legal.

- Páginas públicas en `/legal`: política de privacidad y tratamiento de
  datos (Ley 1581 de 2012), términos y condiciones, cookies, cobros y
  reembolsos (la app es gratis) y licencias, enlazadas en el pie de página.
- **Sin cookies de seguimiento.** Google Fonts era lo único externo que se
  cargaba sin preguntar; ahora sólo se carga si la persona lo acepta en el
  aviso de cookies (dos botones iguales, sin muro, se cambia desde el pie).
- **Consentimiento con prueba:** casilla desmarcada y obligatoria al crear la
  cuenta, diálogo único para cuentas existentes o cuando cambia
  `LEGAL_VERSION`, y registro inmutable en `legal_consents`.
- **Donación voluntaria, sin publicidad:** con `VITE_DONATION_URL` la cabecera y el pie
  muestran «☕ Invítame un café» (píldora compacta con el color principal de la
  paleta de cada persona, en la cabecera y en el pie), un enlace normal a Ko-fi, Buy Me a Coffee,
  GitHub Sponsors o PayPal. No carga scripts ni cookies, no toca la CSP y
  no desbloquea nada. Vacía, no aparece.
- Auditoría de SDKs y de patrones oscuros, inventario de datos, texto
  alternativo con prueba automática y licencias de dependencias revisadas en
  CI (`scripts/licenses.test.ts`).

Detalle y pendientes del administrador en [docs/LEGAL.md](docs/LEGAL.md).

## Despliegue y versiones

Cada merge a `master` se despliega solo:

1. **Netlify** compila con `npm run build` y publica `dist/`.
2. El flujo [`Deploy`](.github/workflows/deploy.yml) aplica las migraciones
   nuevas, configura el inicio de sesión, publica las Edge Functions y deja
   listos los avisos push.
3. Se crea un **release** `vX.Y.Z` con notas agrupadas por tipo. La versión
   sigue [SemVer](https://semver.org/lang/es/) a partir de los mensajes de
   commit ([Conventional Commits](https://www.conventionalcommits.org/es/)).

La puesta en marcha desde cero (Supabase, secretos de GitHub, cuentas y
Netlify) está paso a paso en [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).

## Documentación

| Documento | Para quién |
| --- | --- |
| [Manual de usuario](docs/MANUAL_DE_USUARIO.md) | Quien usa la app: visitantes, Camila y Juan |
| [Manual de arquitectura](docs/ARQUITECTURA.md) | Quien mantiene o extiende el código |
| [Diagramas](docs/DIAGRAMAS.md) | Flujos, secuencias, despliegue, modelo de datos, permisos, la app de chat, las dedicatorias con su playlist y lo legal (Mermaid) |
| [App de celular](docs/APP_CELULAR.md) | Cómo se instala, cómo funciona sin conexión y cómo publicarla en Google Play |
| [Despliegue y operación](docs/DESPLIEGUE.md) | Quien pone la app en producción o la administra |
| [Seguridad OWASP](docs/SEGURIDAD_OWASP.md) | Cómo se cubre cada riesgo del OWASP Top 10 y del API Security Top 10 |
| [Accesibilidad y SEO](docs/ACCESIBILIDAD.md) | Cómo se cumple WCAG 2.2 AA y qué se hace para los buscadores |
| [Legal y privacidad](docs/LEGAL.md) | Textos legales, consentimiento, cookies, auditoría de terceros, patrones oscuros y licencias |

## Contribuir

Es un proyecto personal, pero las sugerencias y los reportes de errores son
bienvenidos. Lee la [guía de contribución](CONTRIBUTING.md) antes de abrir un
issue o un pull request.

## Apoyar el proyecto

La app es y seguirá siendo gratis, sin anuncios ni rastreo. Si te sirvió o
aprendiste algo del código, puedes invitarme un café:

<a href="https://ko-fi.com/juancarlosestevezvargas"><img src="https://img.shields.io/badge/Ko--fi-Inv%C3%ADtame%20un%20caf%C3%A9-c2185b?style=for-the-badge&logo=kofi&logoColor=white" alt="Invítame un café en Ko-fi"></a>

GitHub también muestra el botón **Sponsor** del repositorio
(`.github/FUNDING.yml`).

## Licencia

El código se publica bajo la [licencia MIT](LICENSE). Las fotos, los textos
personales y las capturas de pantalla **no** están cubiertos por esa licencia
y no pueden reutilizarse.

<div align="center">
<sub>Hecho con mucho amor 💖 por <a href="https://github.com/Juan-Carlos-Estevez-Vargas">Juan Carlos Estevez Vargas</a>.</sub>
</div>
