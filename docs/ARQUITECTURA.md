# Manual de arquitectura

Este documento explica cómo está construida la app, por qué se tomó cada
decisión y dónde tocar para cambiar algo. Los diagramas están en
[DIAGRAMAS.md](DIAGRAMAS.md) y el uso diario en
[MANUAL_DE_USUARIO.md](MANUAL_DE_USUARIO.md).

## 1. Visión general

Es una aplicación web de una sola página (SPA) que se sirve como archivos
estáticos desde Netlify y habla directamente con Supabase. No hay un servidor
propio: la lógica de seguridad vive en la base de datos (Row Level Security y
triggers) y las pocas operaciones que necesitan privilegios de administrador
corren en Edge Functions.

| Capa | Tecnología | Responsabilidad |
| --- | --- | --- |
| Interfaz | React 19, TypeScript estricto, React Router 7 | Pantallas, navegación y estado de la sesión |
| Estilos | SCSS con módulos de Sass y CSS Modules | Sistema de diseño, temas en vivo |
| Datos en el navegador | Puerto `Backend` con dos adaptadores (Supabase y demo) | Aislar la UI del proveedor |
| Autenticación | Supabase Auth (PKCE, rotación de tokens) | Sesiones, enlaces mágicos y recuperación |
| Base de datos | Postgres con RLS, RBAC en SQL y auditoría por triggers | Reglas de negocio y permisos |
| Archivos | Supabase Storage, buckets privados `photos`, `chat-media`, `list-media`, `avatars` y `dedication-media` | Fotos de la página, del chat, de las listas, de perfil y de las dedicatorias (y sus audios) servidas con URLs firmadas |
| Tiempo real | Supabase Realtime | Chat, listas, notificaciones y contenido que se actualiza solo |
| Avisos al celular | Web Push (VAPID), service worker, `pg_net` y Supabase Vault | Notificaciones en la pantalla del dispositivo con la app cerrada |
| Funciones | Edge Functions en Deno | Gestión de cuentas, invitaciones y Web Push |
| Publicación | Netlify (web) y GitHub Actions (backend y releases) | Despliegue continuo en cada merge |

## 2. Estructura del repositorio

```
src/
  app/        armazón: rutas, cabecera, pie de página, manejo de errores
  core/       configuración, validación, errores, EventBus, SEO, autor
  domain/     reglas puras: tipos, permisos, fechas, invitaciones, recuperación, paletas, chat, stickers
  data/       puertos (ports.ts) y adaptadores: supabase/ y demo/
  services/   cola de tareas, pipeline de imágenes (Web Workers), notificaciones, <head>, CAPTCHA (Turnstile)
  state/      contextos de React: backend, auth, contenido, tema, notificaciones, toasts
  ui/         componentes reutilizables: modal, campos, feedback, avatar, paginación, cargador romántico
  features/   funcionalidades: site, auth, admin (panel), super, messages, chat, lists, dedications, music, player, tour
  i18n/       idiomas: store.ts (estado sin React), index.ts (hooks), locales.ts y messages/<idioma>/
  styles/     sistema de diseño SCSS: abstracts, base, components, layout
supabase/
  migrations/ esquema, RLS, triggers, buckets, publicación realtime y avisos push (en orden)
  functions/  admin-users, redeem-invite, send-push (+ _shared/cors.ts, password.ts, rateLimit.ts, captcha.ts)
  templates/  correo de recuperación de contraseña
  tests/      pruebas de RLS sobre PGlite (Postgres en WebAssembly) con un stub de Supabase
scripts/      release.mjs (versión SemVer y notas), build-setup-sql.mjs, check-secrets.mjs (secretos en git y en el build) y audit-edge-deps.mjs (dependencias de las Edge Functions)
docs/         estos manuales
.github/      workflows CI, Deploy, CodeQL y Scorecard
```

La regla de dependencias va de afuera hacia adentro: `features` usa `state`,
`ui`, `services` y `domain`; `domain` y `core` no importan nada de React ni de
Supabase. Eso permite probar las reglas del negocio sin navegador.

## 3. Patrones de diseño

- **Puertos y adaptadores (arquitectura hexagonal).** La UI sólo conoce la
  interfaz `Backend` de `src/data/ports.ts`, dividida en repositorios
  (`ContentRepository`, `PhotoRepository`, `MessagingRepository`,
  `UserRepository`, `InvitationRepository`, `PushRepository`) y pasarelas
  (`AuthGateway`, `RealtimeGateway`). `supabaseBackend.ts` y `demoBackend.ts`
  la implementan.
- **Factory + Strategy.** `createBackend()` (`src/data/backend.ts`) elige el
  adaptador según la configuración y lo importa de forma diferida: el modo demo
  no viaja a producción y el SDK de Supabase no se descarga en demo.
- **Observer.** `SiteContentStore` expone el contenido con
  `useSyncExternalStore` y se refresca por colección cuando llega un cambio en
  tiempo real. `EventBus` (`src/core/events.ts`) desacopla a quien produce un
  evento de quien reacciona.
- **Registry.** Cada tipo de sección de la página tiene su renderizador
  registrado en `features/site/sections/registry.tsx`; agregar uno nuevo no
  toca el resto.
- **Fachada.** `PhotoUploader` esconde la combinación de workers, cola y
  almacenamiento detrás de una sola llamada.
- **Política de acceso.** `AccessPolicy` (`src/domain/permissions.ts`) decide
  qué se muestra. La base de datos vuelve a comprobar cada operación, así que
  ocultar un botón nunca es la única protección.

## 4. Frontend

### Arranque y rutas

`main.tsx` monta `App`, que anida los proveedores en este orden:
`ToastProvider → AuthProvider → SiteContentProvider → NotificationsProvider`.
`ThemedShell` calcula el tema (el de la página con los colores de la persona
encima), monta `ThemeController`, `SeoController` y `PresenceHeartbeat` y
dibuja la cabecera, las rutas y el pie. En producción `main.tsx` registra el
service worker (`public/sw.js`): caché sin conexión, avisos push y aviso de
versión nueva (`src/services/pwa/serviceWorker.ts`). Antes de pintar React
escucha `beforeinstallprompt` (`src/services/pwa/install.ts`) para ofrecer
«Instalar la app». Todo lo de la app de celular está en
[APP_CELULAR.md](APP_CELULAR.md).

- Rutas públicas: `/`, `/entrar`, `/invitacion`, `/recuperar`, `/legal` y
  `/app` (descargar la app).
- Rutas privadas (`src/app/routes.tsx`): `/mensajes`, `/chat`, `/listas`,
  `/listas/:id`, `/cuenta/*` (perfil, colores, idioma, avisos, seguridad y privacidad dentro de `AccountLayout`, que reutiliza el menú lateral de los paneles; `/cuenta` abre `/cuenta/perfil`), `/panel/*` y `/super/*` (`/panel/colores`, de antes,
  redirige a `/cuenta/colores`). Cada una se envuelve en `RequirePermission`, que
  manda a `/entrar?next=…` si no hay sesión y muestra un aviso si falta el
  permiso.
- Todas las áreas privadas se cargan con `lazy()`: quien sólo visita la página
  nunca descarga el código de los paneles.

### Estado

| Contexto | Qué guarda |
| --- | --- |
| `BackendContext` | La instancia del adaptador elegido |
| `AuthContext` | Usuario, perfil (con sus colores), `AccessPolicy` y acciones de sesión; al cerrar sesión da de baja el push del dispositivo |
| `SiteContentStore` | Ajustes, secciones, fotos, hitos, fechas y sorpresas, más las URLs firmadas (pinta primero las guardadas en el dispositivo y luego las frescas) y el orden de las fotos, que cambia al instante y se guarda en cola (`reorderPhotos`) |
| `NotificationsContext` | Avisos, contador sin leer por tipo, notificaciones del sistema y renovación de la suscripción push del dispositivo |
| `ThemeController` | Aplica el tema como custom properties en `:root`: el de la página con los colores de la persona encima (`personalTheme`) |
| `ToastContext` | Mensajes emergentes |

### Fotos

1. `ImageProcessor` reparte cada archivo a un pool de Web Workers
   (`image.worker.ts`, con `OffscreenCanvas`).
2. El worker corrige la orientación EXIF, quita metadatos (GPS incluido),
   reescala con `createImageBitmap(..., { resizeQuality: "high" })` (o por
   mitades si el navegador no lo soporta), aplica nitidez suave
   (`sharpenPixels`, más fuerte cuanto más se reduce) y codifica en WebP (JPEG
   si no se puede) con una búsqueda binaria de la calidad más alta que quepa en
   el tamaño objetivo. Los ajustes viven en `services/images/sizing.ts`:
   álbum 2560 px / ~1,2 MB, compartidas (chat, listas, dedicatorias) 2048 px /
   ~700 KB, miniaturas de 640 px a calidad 0,85.
   Si la foto original mide menos de 1200 px en su lado largo se marca como de
   **baja resolución** (`isLowResolution`) y el panel lo avisa.
3. `TaskQueue` sube con concurrencia 2, reintentos con backoff y cancelación.
4. En la carga masiva, cada foto se ubica en el mes en que se tomó (fecha EXIF)
   y las repetidas se saltan gracias a una huella SHA-256 guardada en
   `photos.source_hash`.
5. **Cambiar una foto**: `photos.replace` (álbum) y
   `dedications.replacePhoto` suben el archivo nuevo, actualizan la misma fila
   (leyenda, fecha, orden y mensaje se conservan) y después borran los archivos
   viejos. Si guardar la fila falla, se borran los nuevos.
6. Las fotos de perfil pasan por el mismo worker con otro tamaño (640 px,
   unos 160 KB) y van al bucket privado `avatars`, en la carpeta de cada
   persona.

### Videos

1. `domain/media.ts` decide qué es un video: al elegirlo, por su tipo
   (`video/*`) o extensión (`.mov`, `.mp4`, `.webm`…); ya guardado, por la
   ruta (`isVideoPath`: termina en `.mp4` o `.webm`). Así no hacen falta
   columnas nuevas: un video es una foto más cuya miniatura es la portada.
2. `ImageProcessor` (creado con `{ video: true }` en álbum, carga masiva,
   chat, tareas y dedicatorias; el avatar no) manda los videos a
   `services/video/optimizeVideo.ts`, de a uno a la vez.
3. `videoSizing.ts` (`planVideo`) elige 720p, hasta 30 fps y un bitrate que
   depende de la duración para no pasar de 45 MB; si no cabe, avisa que el
   video es muy largo (unos 5 minutos como máximo).
4. `optimizeVideo` carga Mediabunny sólo en ese momento (chunk aparte, fuera
   del precache del service worker) y convierte con WebCodecs a MP4 (H.264 +
   AAC u Opus) o, si no hay H.264, a WebM (VP9), sin metadatos. La portada sale
   de un cuadro del video y pasa por el worker de fotos (WebP). Sin WebCodecs,
   se sube el original sólo si ya es MP4/WebM de 45 MB o menos.
5. Los backends guardan `id.mp4` (o `.webm`) y `id.thumb.webp`
   (`thumbExtension`). `ui/Media.tsx` (`MediaView`, `PlayBadge`) dibuja un
   `<video controls>` en los visores y un ▶ sobre las miniaturas.
6. En Supabase, `20261208000100_videos.sql` sube los buckets a 50 MB con
   `video/mp4` y `video/webm`, acepta `.mp4|.webm` en las reglas de rutas,
   hace que el aviso del chat diga «🎥 Video» y agrega la ruta del archivo al
   último mensaje de `chat_inbox()`.

### Perfil

`/cuenta/perfil` (`features/auth/ProfilePage.tsx`) guarda nombre, frase,
cumpleaños e icono con `users.updateMyProfile`, y la foto con
`users.setMyAvatar`, que sube la nueva, guarda la ruta y borra la anterior
(si algo falla, borra la recién subida). `ui/Avatar.tsx` dibuja a cualquier
persona: su foto con URL firmada, si no su icono y si no la inicial; lo usan
la cabecera, Mi cuenta, el chat y las listas. `ProfileCard` muestra el perfil
de otra persona desde el chat. `domain/profile.ts` calcula la fecha del
cumpleaños (día y mes) y los días que faltan.

### Fechas especiales

- `domain/specialDays.ts` (puro y probado): las siete fechas en orden de
  prioridad (`SPECIAL_DAY_IDS`), su paleta, emojis y lluvia
  (`SPECIAL_DAY_STYLES`), `specialDayOn()` para saber qué toca hoy,
  `friendshipDay()` (tercer sábado de septiembre) y `specialTheme()`, que pone
  los colores del día encima del tema de la página. La configuración
  (`enabled`, `birthday`, `birthdayName`, `off`) viaja en
  `site_settings.effects.specialDays` y la limpia `normalizeSpecialDays()`
  desde `normalizeEffects()`; por eso la protege el mismo trigger
  `guard_site_settings` (`theme.manage`) y no hizo falta migración.
- `state/SpecialDayContext.tsx` calcula la fecha de hoy con la hora local,
  vuelve a mirar a la medianoche, lee la vista previa (`?tema=<id>`, guardada
  en `sessionStorage`; `?tema=normal` la quita) y marca
  `<html data-special="…">`.
- `app/App.tsx` usa `specialTheme()` en lugar de los colores personales ese
  día; `app/SpecialDayRibbon.tsx` pone la franja bajo la cabecera,
  `sections/Hero.tsx` el saludo grande y `SitePage.tsx` los emojis del día y la
  lluvia de bienvenida (una vez por día y pestaña, nada con «Reducir
  animaciones»). Los detalles por fecha están en `styles/layout/_special.scss`.
- La escena de cada fecha está en `style.scene` (`SpecialScene`: lo que cae,
  confeti, guirnalda de emojis, luces o banderines, suelo, lo que vuela, lo que
  cuelga, telarañas y fuegos artificiales). `app/SpecialDayScene.tsx` la
  dibuja: `SpecialDayGarland` va en el flujo bajo la cabecera y
  `SpecialDayScene` es una capa fija detrás del contenido, sin clics y con
  `aria-hidden`. Todo se anima con CSS (`transform` y `opacity`) y las
  posiciones salen del índice; con «Reducir animaciones» no se pinta lo que
  cae, vuela o estalla, y lo demás queda quieto. No sale en el chat.
- `features/admin/theme/SpecialDaysCard.tsx` es la tarjeta de **Apariencia**:
  cumpleaños (a mano o desde el perfil de una cuenta), interruptores y
  «Ver cómo se ve». Los textos están en `i18n/messages/*/special.ts`.
- Música: `domain/specialMusic.ts` (puro y probado) tiene la melodía de cada
  fecha (`SPECIAL_TUNES`, notas MIDI y acordes; originales o de dominio
  público), `tuneSchedule()` que la pasa a segundos, `parseMusicLink()` para
  las canciones propias (YouTube o archivos de audio por https; Spotify no) y
  `musicDayKey()` para recordar «apagada» sólo ese día.
  `services/audio/musicBox.ts` la toca con Web Audio (osciladores con golpe y
  cola, eco suave, programadas medio segundo por delante) y
  `app/SpecialDayMusic.tsx` decide cuándo: empieza con el primer
  `pointerdown`/`keydown` (la regla de autoplay de los navegadores), muestra
  el aviso de cómo apagarla y el botón 🔊/🔇, y si la fecha tiene canciones en
  `effects.specialDays.songs` las toca en orden (YouTube incrustado con
  `youtube-nocookie`, o `<audio>`). Comparte `services/audio/audioFocus.ts`
  con la playlist y la música de la portada (dueño `"special"`): cuando una
  empieza, las otras se pausan. Ese día su botón reemplaza al de la música
  de la portada. No hace falta tocar la CSP: `media-src https:` y
  `frame-src youtube-nocookie` ya estaban.
- Ramo de flores: `domain/bouquets.ts` (puro y probado) tiene las flores de
  cada fecha por su significado (`BOUQUETS`: forma, colores, papel y moño),
  quién lo recibe (`isBouquetRecipient`), la ruta que deja en la actividad
  (`bouquetPath` → `/ramo/<fecha>/<auto|boton>`, sección `ramo`) y
  `fillBouquetMessage` para el mensaje propio. `features/bouquet/` lo muestra:
  `BouquetHost` (dentro de `ConsentGate`) usa `bouquetWindowAt` (en
  `domain/specialDays.ts`: la fecha de hoy o, desde `bouquet.eveHour`, la de
  mañana) para abrirlo solo una vez por fecha y dejar el botón 💐; `BouquetReveal` (carga diferida) es la animación a pantalla
  completa y la notita; `FlowerArt` dibuja en SVG gerberas, peonías, rosas,
  girasoles, dalias, flores de Nochebuena y tulipanes. `bouquetStore` avisa a
  toda la app que está abierto: `ActivityHeartbeat` registra esa «página» y
  la ventana del cumpleaños y las novedades esperan. Encendido, destinataria
  y firma van en `effects.specialDays.bouquet`; el lugar, la hora y el
  mensaje en la tabla `bouquet_notes` (migración 031, sólo con sesión), con
  `listBouquetNotes`/`saveBouquetNote` en `ContentRepository`.
  `ActivityRepository.bouquetViews` alimenta **Auditoría → Actividad → 💐**.
  No tiene entrada en `whatsNew.ts` a propósito: es sorpresa.
  `DEFAULT_DAY_SONGS` pone «El color de tus ojos» (enlace de YouTube) en el
  cumpleaños mientras `songs` no exista en lo guardado.
- `app/SpecialDayPopup.tsx`: la ventana del cumpleaños (un `Modal`), una vez
  por día y navegador, con `effects.specialDays.birthdayMessage` o el texto de
  `special.popup.message`.

### Fin de la relación

- `site_settings.relationship_end` (migración `…1109000400_relationship_end`)
  guarda el día en que terminó la relación; se cambia en **Super → Ajustes del
  sitio** con el permiso `settings.manage` (lo vigila `guard_site_settings`) y
  no puede ser antes de `relationship_start`. La migración la dejó en el
  31 de octubre de 2026 y `…1221000100_relationship_resume` la quitó el
  21 de diciembre de 2026 (se reanudó la cuenta de novios).
- `SitePage` sólo muestra la tarjeta de la carta de despedida
  (`ForYouInvite letter=LATEST_LETTER`) si `relationshipEnded()`.
- `domain/relationship.ts` (puro y probado) decide qué cambia con fecha de fin:
  `counterUntil()` congela el contador en ese día (a medianoche, sin reloj ni
  re-render), `anniversaryStart()` devuelve `null` para que `specialDayOn()` ya
  no celebre el aniversario y `countdownDates()` quita de las cuentas
  regresivas (portada, sección y Panel) la fecha que se repite cada año el día
  en que empezó todo y las marcadas `important_dates.only_together` («Sólo
  mientras estemos juntos» en **Panel → Fechas**; la migración marca el
  aniversario y las que dicen «juntos», como «Navidad juntos»). En el Panel
  esas fechas llevan la etiqueta «pausada: la relación terminó».
- `sections/TogetherCounter.tsx` muestra los números quietos y «El tiempo que
  compartimos, del … al …», sin el subtítulo de la sección («Y contando…»); `sections/Hero.tsx` dice «Del … al …» en vez de
  «Juntos desde …». No se borra nada: si se quita la fecha todo vuelve a como
  estaba.

### Tutorial guiado

`features/tour` tiene tres piezas:

- `tourSteps.ts`: funciones puras que, según la ruta y los permisos, devuelven
  los pasos. Sólo se enseñan las secciones que la cuenta puede usar.
- `tourLayout.ts`: geometría pura del resaltado y la tarjeta (debajo, encima,
  centrada o anclada abajo en pantallas angostas).
- `GuidedTour.tsx`: el botón **Tutorial** fijo en la cabecera y el recorrido,
  dibujado con un portal sobre `document.body`.

Los elementos que el tutorial resalta llevan un atributo `data-tour="…"`. Para
agregar un paso basta con marcar el elemento, añadir su entrada en
`tourSteps.ts` y su título y texto en `i18n/messages/*/tour.ts` (por id); las pruebas en `tourSteps.test.ts` comprueban que cada paso
tenga texto e id único.

### Novedades de cada versión

- `domain/whatsNew.ts` lista las versiones (`RELEASES`, de la más nueva a la
  más antigua) con sus novedades: icono, permiso necesario y página del
  tutorial. Los textos están en `i18n/messages/*/whatsNew.ts`.
  `pendingReleases()` decide qué mostrar: todo lo posterior a la última versión
  vista; si nunca vio ninguna, sólo la última, y nada a una cuenta creada
  después de ella.
- `features/whatsNew/WhatsNew.tsx` abre la ventana al entrar después de una
  actualización, sólo cuando ya se aceptaron los términos (va dentro de
  `ConsentGate`) y sólo con lo que esa cuenta puede usar. La última versión
  vista se guarda por persona en `localStorage` (`whatsNew:seen:<id>`). El pie
  de página la abre con toda la historia.
- **Ver cómo funciona** cierra la ventana, deja un pedido en
  `features/tour/tourRequest.ts` y navega a la página. `GuidedTour` lo toma al
  llegar, espera a que aparezca lo que va a señalar y arranca `featureTour()`:
  la presentación de la novedad, los pasos de esa página y el botón del
  tutorial.

### Idiomas

`src/i18n` es una internacionalización propia, sin dependencias:

- `locales.ts`: los idiomas disponibles (`es`, `en`, `pt`), su etiqueta BCP 47
  y `matchLocale()`, que elige uno a partir de `navigator.languages`.
- `store.ts`: el estado del idioma sin React. `msg()` devuelve el diccionario
  activo, `setLocale()` lo cambia (descarga el diccionario con `import()` si
  hace falta, lo guarda en `localStorage` con la clave `app:lang` y actualiza
  `<html lang>`), y `dateFormat()`, `relativeFormat()` y `formatNumber()` dan
  formateadores de `Intl` en caché por idioma. `domain`, `core` y `services`
  importan sólo de aquí.
- `index.ts`: lo anterior más los hooks `useT()` y `useLocale()`
  (`useSyncExternalStore`): al cambiar de idioma se vuelve a pintar todo sin
  recargar.
- `messages/<idioma>/<namespace>.ts`: un archivo por área (`app`, `auth`,
  `chat`, `lists`, `admin`, `superAdmin`, `tour`…). El español define el tipo
  `Messages`; `en` y `pt` se declaran como `Messages["…"]`, así que una clave
  que falte o sobre no compila. Los textos con variables o plurales son
  funciones (`count: (n) => …`). `i18n.test.ts` comprueba además que las
  formas coinciden y que ninguna traducción quede vacía.

`main.tsx` espera `initI18n()` antes de pintar. El español va en el paquete
principal; `en` y `pt` son chunks aparte.

`core/seo.ts` lo usa también `vite.config.ts` (Node puro), así que no importa
`@/i18n`: recibe los textos por parámetro (`SeoContext.texts`) desde
`SeoController`. Las Edge Functions y la base de datos siguen respondiendo en
español; `core/errors.ts` reconoce los mensajes conocidos (`errors.server`,
`errors.backend`, problemas de contraseña) y los muestra en el idioma activo.
Los avisos que crean los triggers se guardan en español (traducirlos pediría
guardar el idioma de cada persona en `profiles`).

**Contenido escrito en el panel.** `site_settings`, `sections`, `milestones` e
`important_dates` tienen una columna `translations` (jsonb) con la forma
`{ "en": { … }, "pt": { … } }`, que copia la del original (mismas claves y
posiciones; los iconos no se traducen). `domain/contentTranslations.ts`
superpone la traducción del idioma activo sobre el original (`overlay`,
`localizeContent`) y la limpia al leerla (`normalizeTranslations`). La página,
la cabecera y el SEO usan `useLocalizedContent()`; los paneles usan
`useSiteContent()` para editar el original, y `features/admin/ContentLanguage.tsx`
pinta las pestañas de idioma y un campo por cada texto, con el original a la
vista. La migración `20261104000200_seed_translations.sql` traduce el
contenido inicial mientras siga igual al de `seed.sql`.

Los documentos legales en español (`features/legal/documents/*.tsx`) son los
que valen; `documents/en` y `documents/pt` son traducciones que se cargan por
idioma y muestran `legal.translationNotice`.

Para agregar un idioma: copia `messages/en/` a `messages/<código>/`, traduce,
suma la fila en `locales.ts`, el cargador en `store.ts`, ejecuta
`npm run check` y, si quieres legales traducidos, `documents/<código>/`.

### Estilos

- `src/styles/abstracts`: variables, funciones (`space()`, `z()`, `tint()`) y
  mixins; no generan CSS.
- `base`: tokens del tema como custom properties, reset, tipografía,
  utilidades y animaciones.
- `components` y `layout`: piezas BEM reutilizables y estructura.
- Cada funcionalidad carga sus estilos con su ruta (`features/*/styles`) y los
  componentes aislados usan CSS Modules.
- Las capas de `z-index` están centralizadas en `$z-layers`.
- Responsive: las cuadrículas de una columna (`.stack`, la cajita, el chat y
  las listas) usan `grid-template-columns: minmax(0, 1fr)`, así un texto
  largo de una sola línea (el resumen de una notita, un nombre) se recorta
  con «…» en vez de ensanchar la página. Los títulos y palabras largas usan
  `overflow-wrap: anywhere`.

## 5. Backend (Supabase)

### Modelo de datos

Las tablas viven en `public` y se crean con las migraciones de
`supabase/migrations` (el diagrama entidad-relación está en
[DIAGRAMAS.md](DIAGRAMAS.md#modelo-de-datos)):

- **Acceso:** `profiles` (con `theme_colors`, los colores que eligió cada
  persona, y el perfil: `avatar_path` en el bucket `avatars`, `avatar_emoji`,
  `bio` y `birthday`), `permissions`, `role_permissions`, `invitations`.
- **Contenido:** `site_settings` (fila única), `sections`, `photos`,
  `milestones`, `important_dates`, `interruptions`, `interruption_views`.
- **Mensajería:** `notes`, `chat_contacts` (solicitudes `pending` y
  contactos `accepted`, una fila por pareja), `chat_blocks`,
  `chat_conversations` (chats directos, uno por pareja con `direct_key`, y la
  sala de antes como grupo si hacía falta), `chat_participants` (por persona y
  chat: hasta dónde leyó, «escribiendo…», fijado, archivado, silenciado y
  vaciado), `chat_messages` (con `conversation_id`, `reply_to` para responder
  citando, `kind` = `text`, `image` o `sticker`, `edited_at` y `deleted_at`),
  `chat_reactions`, `chat_hidden_messages` (borrados sólo para alguien),
  `chat_reads` (última conexión), `notifications` y `push_subscriptions` (un
  registro por dispositivo con avisos activados). La app de chat
  (`features/chat`) lee la bandeja con `chat_inbox()` y cambia todo con
  funciones `chat_*` que validan la sesión.
- **Listas compartidas:** `todo_lists` (nombre, icono, descripción, fecha y
  quién la creó), `todo_list_members` (con quién se comparte), `todo_items`
  (tareas; con `parent_id` son subtareas de un solo nivel, con fecha,
  responsable y quién la terminó), `todo_materials` y `todo_item_images`.
- **Trazabilidad:** `audit_log`.

### Roles y permisos (RBAC)

- Tres roles: `super_admin` (Juan), `editor` (Camila) y `viewer` (invitado).
- Los permisos (`site.view`, `photos.manage`, `chat.use`, …) están en la tabla
  `permissions` y se asignan por rol en `role_permissions`.
- **Colores:** `site_settings.theme` son los de la página (los ve quien entra
  sin cuenta) y sólo los cambia `theme.manage`. Cada persona guarda los suyos
  en `profiles.theme_colors`: la restricción `is_valid_theme_colors` sólo deja
  claves de la paleta en `#rrggbb`, y `guard_profile_changes` impide que
  alguien cambie los de otra persona, incluso el super administrador.
- **Listas:** `lists.use` (editora e invitado lo tienen) deja crear listas.
  Lo de adentro no depende de un permiso sino de ser miembro:
  `is_list_member(id)` decide qué lista, tarea, material o foto ve y cambia
  cada persona. Cualquier miembro suma a otros que tengan `lists.use`; cada
  quien puede salirse; sólo quien la creó saca a otros o la borra.
- `has_permission(p)` resuelve en SQL si la persona actual tiene un permiso;
  todas las políticas RLS la usan. El super administrador los tiene todos.
- Triggers (`guard_profile_changes`, `guard_site_settings`,
  `guard_section_changes`) impiden escalar privilegios, cambiar el propio rol o
  dejar el sitio sin super administrador.

### Triggers y automatismos

- `handle_new_user`: crea el perfil de cada usuario nuevo de Auth.
- `chat_presence(p_read)`: única forma de escribir en `chat_reads`. Guarda
  la última conexión de quien la llama y, con `p_read`, que leyó el chat hasta
  ese momento. Usa `auth.uid()`, así nadie marca vistos en nombre de otro.
- `notify_new_note`, `notify_new_chat_message` y `notify_new_interruption`:
  escriben en `notifications` cuando llega una notita, un mensaje o se
  publica una sorpresa ya activa (en ese caso sólo para su destinataria). Sólo los triggers y `send_test_notification`
  escriben ahí. En el chat se reutiliza el aviso sin leer.
- `dispatch_push` (trigger `notifications_push`): por cada aviso nuevo o
  renovado llama a `send-push` con `pg_net`, usando la URL y el secreto
  guardados en Supabase Vault.
- `register_push_subscription(...)`: guarda el dispositivo a nombre de quien
  tiene la sesión (si era de otra cuenta, pasa a la nueva).
- `send_test_notification()`: aviso de prueba para uno mismo, uno por minuto.
- `create_todo_list(...)`: crea una lista y suma a las personas elegidas en un
  solo paso (`add_list_owner` mete siempre a quien la crea).
- `guard_todo_item`: una tarea no cambia de lista, una subtarea es de la misma
  lista y de un solo nivel, sólo se asigna a miembros, y quién y cuándo la
  terminó lo pone la base. `guard_todo_image` deja cada foto en la carpeta de
  su lista y hasta 12 por tarea.
- `notify_list_member_added` y `notify_todo_item` (vía
  `notify_list_members`): avisan al sumar a alguien, al agregar o terminar una
  tarea y al asignarla. Como en el chat, el aviso sin leer de una lista se
  actualiza en vez de sumar otro.
- `guard_profile_changes`: sólo quien tiene `users.manage` cambia roles o
  activa y desactiva cuentas, siempre queda un super administrador activo, y
  sólo cada persona cambia sus colores, foto, icono, frase y cumpleaños. La foto debe estar en `avatars/<su id>/`
  (`profiles_avatar_own_folder`).
- `audit_row`: registra en `audit_log` cada INSERT, UPDATE o DELETE de las
  tablas auditadas. Los mensajes privados no se registran. La pantalla de
  Auditoría pide una página a la vez con sus filtros (mes, sección, acción,
  persona y orden) y el total con `count: "exact"`; las reglas de meses y
  páginas viven en `domain/audit.ts` y `domain/pagination.ts`.
- `activity_track`: registra la actividad de cada persona (visita, páginas,
  tiempo y dispositivo) con su propia cuenta; sólo quien tiene `audit.view` la
  lee. El latido lo manda `state/ActivityHeartbeat.tsx` y las reglas puras (a
  qué sección pertenece cada ruta, limpieza de la ruta, dispositivo y totales)
  viven en `domain/activity.ts`. No se guarda el contenido de los mensajes ni
  las teclas, y a nadie se le muestra un aviso.
- Publicación `supabase_realtime`: avisa al navegador de los cambios.

### Edge Functions

| Función | Quién la llama | Qué hace |
| --- | --- | --- |
| `admin-users` | Super administrador con sesión | Crear, desactivar o borrar cuentas, generar enlaces de recuperación y quitar la verificación en dos pasos (`reset_two_step`) |
| `redeem-invite` | Cualquiera con un enlace de invitación | Comprobar y canjear la invitación de forma atómica |
| `send-push` | La base de datos (trigger `notifications_push` con `pg_net`) en cada aviso nuevo; `GET` desde el navegador | Enviar Web Push a los dispositivos suscritos; entregar la clave pública VAPID |

La `service_role` key sólo existe dentro de estas funciones; nunca llega al
navegador ni al repositorio.

## 6. Seguridad

| Amenaza | Defensa |
| --- | --- |
| Alguien lee o cambia datos ajenos | RLS en todas las tablas con `has_permission` |
| Alguien se da más permisos | Triggers que bloquean cambios de rol y protegen al último super admin |
| Robo del token de sesión por un script inyectado | CSP estricta (sólo scripts propios, conexiones sólo a Supabase), sin `eval` ni iframes |
| Contraseña robada o adivinada | Verificación en dos pasos opcional (TOTP de Supabase Auth). Para quien la activa, `mfa_ok()` exige una sesión `aal2`: `check_request()` (pre-request de PostgREST) corta tablas y `rpc`, y la política restrictiva «dos pasos: falta el código» en cada tabla y en `storage.objects` cubre Realtime y Storage. En la app, `TwoStepGate` reemplaza todas las páginas hasta escribir el código ([diagrama](DIAGRAMAS.md#verificación-en-dos-pasos)) |
| Token de sesión robado y reutilizado | Tokens de 1 hora con rotación de tokens de refresco y cierre en todos los dispositivos |
| Enlaces de invitación o recuperación filtrados | Token aleatorio de un solo uso en el `#fragmento`, que no llega a servidores ni registros; en la base sólo se guarda su SHA-256; caducan |
| Redirecciones abiertas | `?next=` sólo acepta rutas internas (`safeRedirect.ts`) |
| Fotos expuestas | Buckets privados, sólo imágenes de hasta 5 MB, URLs firmadas, metadatos borrados al subir |
| Alguien sube o borra fotos del chat de otro | En `chat-media` cada persona sólo escribe y borra en su carpeta (`<user_id>/`), y un mensaje sólo puede apuntar a fotos de esa carpeta |
| Avisos falsos o push a dispositivos ajenos | Sólo triggers crean avisos; `send-push` exige un secreto que vive en Vault y en los secretos de la función, nunca en el repositorio; cada dispositivo pertenece a una sola cuenta y se da de baja al cerrar sesión |
| Alguien ve una dedicatoria ajena o la cambia sin ser quien la escribió | RLS con `can_see_dedication` (autor, destinataria o «para todos», siempre con `dedications.use`) e `is_dedication_author` para escribir; fotos y audios en `dedication-media/<id>/` con las mismas reglas en el bucket |
| Alguien ve o cambia una lista ajena | RLS con `is_list_member` en las cinco tablas; las fotos van en `list-media/<list_id>/` y el bucket sólo deja ver, subir y borrar a los miembros de esa lista |
| Perfil ajeno | El trigger `guard_profile_changes` sólo deja que cada persona cambie su foto, icono, frase y cumpleaños; las fotos van en `avatars/<user_id>/` (2 MB) y sólo su dueña o dueño sube o borra ahí |
| Colores ajenos | `profiles.theme_colors` sólo lo cambia su dueña o dueño y sólo acepta colores `#rrggbb` |
| Clickjacking y fugas de referer | `X-Frame-Options`, `frame-ancestors 'none'`, `Referrer-Policy` |
| Enumeración de cuentas | La recuperación responde igual exista o no el correo |

Las cabeceras están en `public/_headers` (Netlify) y `vercel.json`; una prueba
(`securityHeaders.test.ts`) comprueba que coincidan.

## 7. Tiempo real y notificaciones

### Chat tipo WhatsApp

- **Última conexión:** `PresenceHeartbeat` llama a `chat_presence()` cada
  30 s mientras la app está abierta y visible. Si el último latido tiene menos
  de 75 s, la otra persona ve «en línea»; si no, «últ. vez…».
- **Vistos:** al abrir el chat (y cada vez que llega algo con el chat a la
  vista) se llama `chat_presence(true)`. Un mensaje propio está *visto* si
  alguien leyó después de su hora, *entregado* si alguien se conectó después y
  *enviado* si no. Las reglas son funciones puras en `src/domain/chat.ts`.
- **Respuestas:** `chat_messages.reply_to` apunta al mensaje citado; la
  consulta lo trae embebido (`reply:reply_to(...)`). Si el original se borra,
  la respuesta pierde la cita (`on delete set null`).
- **Fotos:** el navegador las achica (borde máximo 1600 px, ~350 KB, WebP o
  JPEG sin metadatos) con el mismo `ImageProcessor` del panel, sube la foto y
  su miniatura a `chat-media/<user_id>/<id>.webp` y luego inserta el mensaje
  con `kind = 'image'`. Si el insert falla, borra lo que subió. La
  conversación pide URLs firmadas sólo para las miniaturas, y la foto grande
  al abrir el visor.
- **Stickers:** son emoji con una frase, definidos en `src/domain/stickers.ts`;
  la base de datos sólo guarda el id (`sticker`). No hay imágenes externas.
- La restricción `chat_messages_content` exige lo de cada tipo: el texto no
  puede ir vacío, la foto necesita sus dos rutas y el sticker no lleva texto.
  El aviso de un mensaje nuevo dice «📷 Foto» o «✨ Sticker».
- `chat_reads` está en la publicación de Realtime: los vistos y la conexión se
  actualizan sin recargar.

### Listas compartidas

- `ListsPage` (`/listas`) muestra las listas de la persona con su avance y la
  fecha más cercana; `ListPage` (`/listas/:id`) la lista con sus tareas, y
  `TaskEditor` el detalle de una tarea, que se guarda solo.
- Las cinco tablas están en la publicación de Realtime: lo que hace una
  persona aparece en la pantalla de las demás sin recargar (las recargas se
  agrupan en 250 ms).
- Las reglas puras (árbol de tareas, avance, fechas, estado y si se hizo a
  tiempo) están en `src/domain/lists.ts` y tienen pruebas.
- **Estado de una tarea**: no hay columna `status`; sale de `started_at` y
  `done_at` (`taskStatusOf`). El trigger `guard_todo_item` pone esas fechas,
  quién lo hizo y, al terminarla, copia `due_on` en `done_due_on`, que no
  cambia después. `timelinessOf` compara el día local de `done_at` con
  `done_due_on`. `lists.setItemStatus(id, status)` es lo único que usa la
  interfaz para cambiar el estado (migración `20261118000100_list_task_status`).

### Dedicatorias y playlist

- `DedicationsPage` (`/dedicatorias` y `/dedicatorias/playlist`) muestra las
  tarjetas con filtro (todas, recibidas, enviadas) y la pestaña Playlist;
  `DedicationPage` (`/dedicatorias/:id`) la carta, con modo edición para
  quien la escribió. `SongAdder` agrega una canción por enlace o archivo e
  `ImportSongsModal` muchas a la vez.
- **Quién la vio**: al abrir una dedicatoria, `dedications.markSeen` llama a
  `mark_dedication_seen`, que anota a la persona en `dedication_views`
  (primera y última vez; quien la escribió no cuenta). La política de lectura
  deja ver todas las filas sólo a la autora; cada persona ve la suya.
  `SeenBy` (en `parts.tsx`) muestra quién la vio y quién falta, y las
  tarjetas de las mías llevan «👀 Vista» o «👀 2/3»
  (`dedicationReaders` en `domain/dedications.ts`).
- Las reglas puras están en `src/domain/songs.ts` (reconocer enlaces de
  YouTube y Spotify, URL del reproductor, armar la playlist, exportar a M3U,
  cola de YouTube, enlaces de Spotify, leer un `.m3u` o enlaces pegados) y
  `src/domain/dedications.ts` (límites, filtros y quién ve qué), con pruebas.
- `features/player/PlayerContext` guarda la cola por encima de las rutas, así
  que la música no se corta al navegar. `MiniPlayer` dibuja un reproductor
  distinto según la fuente: iframe de YouTube (`youtube-nocookie`, eventos por
  `postMessage`, sin cargar su script), iframe de Spotify, `<audio>` con URL
  firmada o un botón para abrir el enlace. Pasa sola a la siguiente cuando
  YouTube o el audio avisan que terminó, y publica título y botones en la
  Media Session.
- `services/audio/audioFocus.ts` es un bus pequeño entre la música de fondo
  (`MusicToggle`) y la playlist: la que empieza a sonar pausa a la otra.
- La CSP abre `frame-src` sólo a `https://www.youtube-nocookie.com` y
  `https://open.spotify.com`.

### Reproductor de música

- El ícono ♪ de la portada (`MusicButton` en `features/site/MusicToggle.tsx`)
  pide abrir el panel con `openMusicHub()` (`features/music/musicHubStore.ts`).
  `MusicHubHost`, montado en `App` dentro de `ConsentGate`, carga aparte
  `MusicHub.tsx` sólo cuando se abre y sólo con `dedications.use`. Sin cuenta
  el ícono sigue siendo el `MusicToggle` de la canción de fondo.
- `MusicHub` tiene tres pestañas: «Nuestra playlist» (`buildPlaylist` de las
  dedicatorias + la canción de fondo), «Buscar» y «Mis playlists». No toca
  audio: arma colas con `toPlayerTracks`/`musicToPlayerTracks` y se las da a
  `PlayerContext.play()`. `PlayerTrack` ahora dice de dónde viene (`from`:
  dedicatoria, playlist, búsqueda o fondo) y trae la carátula; el tipo
  `preview` es un audio con enlace directo (vista previa de iTunes o la canción
  de fondo) que `MiniPlayer` toca con `<audio>`.
- Puerto `MusicRepository` (`data/ports.ts`): `search`, playlists y sus
  canciones. En Supabase la búsqueda es la Edge Function `music-search`
  (YouTube Data API con el secreto `YOUTUBE_API_KEY`; si no, iTunes Search API,
  y la respuesta trae `fallback`: `no_key`, `quota` o `error`). Los resultados
  de YouTube se guardan 7 días en `music_search_cache` (migración
  `20270102000100`: SHA-256 de la búsqueda, sin texto ni persona, sin
  políticas: sólo la función con la clave de servicio) para ahorrar cuota.
  La última búsqueda del panel va con el id de la cuenta y `PlayerContext`
  vacía la cola cuando cambia la cuenta, así nada de una persona le queda a
  la otra en el mismo dispositivo. Las playlists son las tablas `music_playlists` y `music_playlist_songs`
  (migración `20261221000200`, RLS sólo para la dueña). En el modo demo
  (`data/demo/demoMusic.ts`) se busca en `DEMO_CATALOG`.
- Las reglas puras están en `src/domain/music.ts` (`sanitizeTrack`, carátulas
  permitidas, nombres, orden, duración), con pruebas. La CSP abre `img-src` a
  `https://i.ytimg.com` y `https://*.mzstatic.com` para las carátulas.

### Avisos

1. Una notita, un mensaje, una sorpresa o algo en una lista se inserta con RLS.
2. Un trigger crea la fila en `notifications` para la otra persona. En el
   chat, si ya hay un aviso sin leer, se actualiza con el último mensaje (la
   campana muestra uno solo, pero cada mensaje avisa al celular).
3. Realtime la entrega al navegador abierto: se actualizan la campanita y los
   contadores y aparece un toast. Si la pestaña está en segundo plano y el
   dispositivo no tiene push, se muestra una notificación del sistema.
4. El trigger `notifications_push` lee de Supabase Vault la URL de `send-push`
   y su secreto y la llama con `pg_net`. Si no están, no hace nada; si falla,
   el aviso se guarda igual. `send-push` manda el Web Push (VAPID) a los
   dispositivos de esa persona y borra las suscripciones vencidas.
5. El service worker (`public/sw.js`) muestra el aviso en la pantalla de
   notificaciones (los del chat se agrupan en uno, y los de cada lista en uno
   por lista) y abre el enlace al tocarlo.

Cada dispositivo se suscribe con `register_push_subscription`, que lo pone a
nombre de quien inició sesión por última vez en él; al cerrar sesión la
suscripción se borra. La clave pública VAPID se pide a `send-push` (`GET`), así
que no hay que configurarla en Netlify. El flujo *Deploy* genera las claves y
el secreto la primera vez y los guarda en los secretos de Supabase y en Vault.

## 8. Integración y despliegue continuos

- **CI** (`.github/workflows/ci.yml`): en cada push y pull request ejecuta
  typecheck, lint, pruebas (unitarias y de RLS sobre PGlite) y build.
- **Deploy** (`.github/workflows/deploy.yml`): en cada merge a `master`
  - vuelve a correr las pruebas,
  - aplica las migraciones nuevas en Supabase,
  - configura Auth (URLs, registro cerrado, plantilla y SMTP opcional),
  - publica las Edge Functions,
  - configura los avisos push (claves VAPID y secreto la primera vez, en los
    secretos de Supabase y en Vault),
  - y en el job `release` calcula la versión y crea el tag y el release.
- **Netlify** publica la web sola con cada merge (`netlify.toml`). El build
  trae los tags para que el pie de página muestre la misma versión que el
  release.
- **CodeQL** (`.github/workflows/codeql.yml`): en cada PR, en cada merge y
  cada lunes busca fallas de seguridad en el código TypeScript y en los
  flujos de GitHub Actions.
- **Scorecard** (`.github/workflows/scorecard.yml`): en cada merge y cada
  lunes puntúa las prácticas del repo con OpenSSF Scorecard.

### Versionado

`scripts/release.mjs` sigue SemVer a partir de los mensajes de commit
(Conventional Commits) desde el último tag:

- `tipo!:` o `BREAKING CHANGE` → versión mayor;
- `feat:` → versión menor;
- cualquier otro → parche.

Un salto manual en `package.json` manda sobre el cálculo.

## 9. Pruebas

| Tipo | Dónde | Qué cubren |
| --- | --- | --- |
| Unitarias de dominio | `src/domain/*.test.ts` | Fechas, invitaciones, recuperación, paletas y colores por persona, chat (vistos, última conexión, vistas previas), stickers, listas (avance, fechas, subtareas), perfil (cumpleaños, inicial) |
| Unitarias de núcleo | `src/core/*.test.ts` | Validación, redirecciones seguras, SEO, cabeceras |
| Servicios | `src/services/**/*.test.ts` | Cola de tareas, EXIF, tamaños, carga masiva, fichas del CAPTCHA |
| Tutorial | `src/features/tour/*.test.ts` | Pasos por rol y posición de la tarjeta |
| Base de datos | `supabase/tests/rls.test.ts` | Políticas RLS, triggers, buckets, listas compartidas, perfiles y avisos push sobre PGlite (con Vault y `pg_net` simulados en `supabaseStub.ts`) |
| Releases | `scripts/release.test.ts` | Cálculo de versión y notas |

`npm run check` corre typecheck, lint y todas las pruebas.

## 10. Cómo extender la app

- **Nueva pantalla privada:** crea el componente en `features/<area>`, añade
  la ruta en `src/app/routes.tsx` con su `RequirePermission`, el enlace en el
  menú y, si conviene, sus pasos en `tourSteps.ts`.
- **Nuevo permiso:** agrégalo en una migración nueva (tabla `permissions` y
  `role_permissions`), en `PERMISSIONS` y `DEFAULT_ROLE_PERMISSIONS` y en las
  políticas RLS que lo usen; añade una prueba en `rls.test.ts`.
- **Nueva tabla:** migración nueva con RLS activada y políticas, trigger de
  auditoría si es contenido, método en el puerto y en los dos adaptadores.
- **Nuevo tipo de sección:** regístralo en `sections/registry.tsx` y en su
  editor; no hace falta tocar el resto.

Las migraciones ya aplicadas no se editan: cada cambio va en un archivo nuevo
con fecha posterior. Después de agregar una, corre `npm run db:setup-sql` (una
prueba comprueba que `supabase/setup.sql` esté al día).

## 11. Migraciones

| Archivo | Qué hace |
| --- | --- |
| `…1015000100_core_schema` | Perfiles, roles, permisos, `has_permission` y protección contra escalada |
| `…1015000200_content` | Ajustes, secciones, fotos, hitos, fechas y sorpresas |
| `…1015000300_messaging` | Cajita, chat, avisos y suscripciones push |
| `…1015000400_audit_realtime` | Auditoría por triggers y publicación de Realtime |
| `…1015000500_photo_fingerprint` | Huella SHA-256 de cada foto para saltar repetidas |
| `…1015000600_theme_palette` | Permiso de paleta para Camila (lo retira `personal_colors`) |
| `…1015000700_invitations` | Invitaciones por enlace o QR |
| `…1020000100_chat_replies_presence` | Respuestas citando, última conexión y vistos |
| `…1020000200_chat_media` | Fotos y stickers en el chat, bucket `chat-media` |
| `…1020000300_personal_colors` | Colores por persona y Rosa vino para quien no tiene cuenta |
| `…1020000400_device_push` | Avisos al celular, avisos de sorpresas y aviso de prueba |
| `…1021000100_todo_lists` | Listas compartidas con tareas, subtareas, materiales y fotos, bucket `list-media` y permiso `lists.use` |
| `…1021000200_profile_details` | Perfil editable: foto (bucket `avatars`), icono, frase y cumpleaños |
| `…1027000100_owasp_hardening` | Refuerzo OWASP: avisos inmutables, autoría, SSRF del push y límites de velocidad |
| `…1103000100_chat_app` | App de chat: contactos, solicitudes, bloqueos, conversaciones privadas, vistos y «escribiendo…» por chat, edición, borrado, reacciones y búsqueda |
| `…1103000500_surprise_recipient` | Cada sorpresa es para una persona (`recipient_id`): sólo ella la ve y recibe el aviso, nunca quien la creó; en el panel cada quien gestiona sólo las suyas |
| `…1103000800_security_review` | Revisión de seguridad: `created_by`/`created_at` inmutables en fotos y sorpresas, reacciones que no se mueven de mensaje, límite de sorpresas y contador `edge_rate_limits` para las Edge Functions |
| `…1105000100_received_surprises` | Las sorpresas recibidas se quedan: la destinataria lee las que ya empezaron si siguen activas o ya las vio (aunque vencieran), para la Cajita → Recibidas; el aviso lleva a `/mensajes` |
| `…1108000100_dedications` | Dedicatorias con fotos y canciones (YouTube, Spotify, audio o enlace), permiso `dedications.use`, avisos, límites, bucket `dedication-media` y `reorder_dedication_songs` |
| `…1109000100_dedication_photo_replace` | Quien escribió la dedicatoria puede cambiar el archivo de una foto (`path`, `thumb_path`, medidas); un trigger exige que siga en la carpeta de su dedicatoria |
| `…1109000200_dedication_views` | Quién vio cada dedicatoria: tabla `dedication_views`, función `mark_dedication_seen` y lectura sólo para la autora (y cada persona su fila) |
| `…1109000300_two_step` | Verificación en dos pasos: `mfa_ok()`, política restrictiva en cada tabla y en `storage.objects`, `check_request()` como pre-request de PostgREST y `two_step_users()` para Usuarios |
| `…1109000400_relationship_end` | Fin de la relación: `site_settings.relationship_end` (no antes del inicio, puesta en el 31 de octubre de 2026), `important_dates.only_together` y `guard_site_settings` que también la protege con `settings.manage` |
| `…1118000100_list_task_status` | Tareas con estado: `todo_items.started_at`, `started_by` y `done_due_on`; `guard_todo_item` pone esas fechas y congela la fecha límite al terminar, y `notify_todo_item` avisa «⏳» al empezar una tarea |
| `…1119000100_activity_tracking` | Seguimiento de actividad: tablas `activity_sessions` y `activity_page_views`, función `activity_track` (security definer), lectura sólo con `audit.view`, política restrictiva de dos pasos y publicación de Realtime; borra lo de más de 180 días |
| `…1221000100_relationship_resume` | Se reanuda la cuenta de novios: quita `relationship_end` si sigue en el 31 de octubre de 2026 (si se cambió a mano no la toca) |
