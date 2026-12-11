# TL360 — Directorio Comercial y Turnos de Trenque Lauquen

Proyecto final universitario — **Frontend Web Moderno** del directorio comercial y sistema de reserva de turnos de la ciudad de Trenque Lauquen.

Plataforma que conecta vecinos con comercios locales: búsqueda por rubro, fichas con contacto multicanal, mapa, y agenda online con turnero por franjas horarias.

> **Entrega evaluable 100% standalone:** este repositorio es autónomo. No requiere backend ni base de datos para su corrección gracias al **Modo Mock** en memoria.

---

## Guía Rápida de Inicio (Quickstart)

Requisitos: **Node.js 20+** y **npm 10+**.

```bash
git clone https://github.com/TomasBlanco01/tl360-frontend.git
cd tl360-frontend
npm install
npm run dev
```

Abrir **http://localhost:5173** — la aplicación carga con datos de ejemplo completos sin configuración adicional.

Otros comandos:

```bash
npm run build        # Build de producción (SvelteKit + Vite)
npm run preview      # Previsualizar build
npm run check        # Verificación de tipos (svelte-check + TypeScript)
npm test             # Tests unitarios y de integración (Vitest + Testing Library)
npm run test:coverage # Cobertura (reporte HTML en coverage/)
npm run test:e2e     # E2E con Playwright (requiere `npx playwright install chromium`)
```

> **Nota Windows:** el adapter Vercel crea symlinks en `.vercel/output/functions` al empaquetar. En Windows sin Modo Desarrollador puede fallar con `EPERM` solo en esa fase final; el build de SvelteKit (`vite build`) completa correctamente. En CI/CD Linux (Vercel) no ocurre.

---

## Modo Mock — Evaluación sin Dependencias Externas

Con `PUBLIC_MOCK_MODE=true` (valor por defecto documentado en `.env.example`), el frontend **emula el 100% de las respuestas de API en memoria** sin tocar ningún backend ni base de datos.

- **Implementación:** `src/lib/api.ts` delega a `src/lib/mock/handler.ts` + datos seed en `src/lib/mock/data.ts` (27 rubros, 54 comercios, horarios, teléfonos, fotos, turnos).
- **Activación:** copiar `.env.example` a `.env` — ya viene con `PUBLIC_MOCK_MODE=true`. No se requiere configurar `PUBLIC_API_URL`.
- **Datos en memoria:** viven solo en la pestaña del navegador; **se resetean al recargar** la página. Ideal para recorrer todas las pantallas con contenido realista.
- **Backend real (opcional):** para consumir el backend Rust/Axum, poner `PUBLIC_MOCK_MODE=false` y apuntar `PUBLIC_API_URL=http://localhost:3001` con el backend corriendo.

Variables de entorno (ver `.env.example`):

```ini
PUBLIC_API_URL=http://localhost:3001
PUBLIC_MOCK_MODE=true
```

---

## Cuentas Demo para la Corrección

En modo mock **cualquier contraseña es válida** (no se valida). Usar estos emails para probar cada rol:

| Email              | Rol        | Qué probar                                                                                                                                                       |
| ------------------ | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cliente@demo.com` | Cliente    | Buscar comercios, reservar turnos, favoritos, historial en `/cuenta`, mapa                                                                                       |
| `negocio@demo.com` | Comercio   | Gestionar ficha, horarios, colaboradores, teléfonos múltiples, fotos, redes sociales, publicidades en `/negocio` (ficha pre-cargada: "Estilo Urbano Peluquería") |
| `admin@demo.com`   | Superadmin | Verificación de comercios, ABM de rubros/usuarios, publicidades, difusiones y reportes en `/admin`                                                               |

También funciona cualquier otro email no listado — ingresará como `cliente`.

---

## Funcionalidades Implementadas

- **Directorio:** listado con búsqueda unificada por nombre y rubro (con sinónimos y relevancia), filtro por rubro (17 rubros con reserva + 10 solo-contacto), tarjetas con calificación y badge de estado. El **mapa agrupa los comercios por zoom** (clusters por píxeles que se desagrupan al acercarse) y el listado sigue los límites visibles del mapa. El botón **"Cerca de mí"** (RF-07) pide ubicación con consentimiento, ordena por cercanía + abiertos primero desde el backend y muestra la distancia en cada tarjeta; las coordenadas quedan en la URL para compartir o volver atrás.
- **Etiquetas (RF-18):** el comercio marca accesibilidad y servicios en `/negocio` (rampa, baño adaptado, apto celíacos, acepta mascotas, Wi-Fi, etc.); el directorio filtra por una o varias con semántica AND y el backend real las devuelve en el listado y la ficha.
- **Ficha de comercio:** horarios semanales, teléfonos múltiples con Llamar/WhatsApp, fotos, Instagram/Facebook, mapa embebido, indicador abierto/cerrado, favoritos y ruta **"Cómo llegar"** (geolocalización + OSRM, con respaldo de Google Maps).
- **Turnero:** selección de servicio y profesional ("Cualquiera disponible" por defecto) → fecha → grilla de slots → confirmación. Cada servicio ocupa su duración en la agenda de su profesional; maneja solapamientos (409), feriados y filtrado de horas pasadas.
- **Servicios y profesionales:** el comercio los carga en `/negocio` → Horarios (nombre, duración y precio); la ficha los muestra con su precio y "Mis turnos" y la agenda del comercio indican servicio y profesional.
- **Fotos:** "Subir foto" en la ficha del comercio, publicidades, difusiones y `/publicitar`. El navegador achica la imagen a 1280 px y la pasa a WebP (tope 240 KB) antes de subirla al backend (`lib/imagenes.ts`), que la guarda en Cloudinary; la base conserva solo la URL.
- **Cancelación (RF-05):** el cliente cancela desde `/cuenta` con la anticipación del comercio y el dueño desde “Turnos recibidos” en `/negocio`; en ese caso se avisa al cliente y el horario queda libre. El panel sigue mostrando los turnos ya recibidos aunque el comercio desactive las reservas nuevas.
- **Turnos de mostrador (RF-04):** el comercio agenda desde “Mis turnos” un turno para alguien sin cuenta (nombre, correo y nota opcionales). Usa la misma grilla y el mismo control de solapamientos que la reserva online, y se contabiliza en el resumen del período.
- **Difusión (RF-06):** carrusel de destacados con botón compartir (Web Share / WhatsApp), colectas y eventos sin comercio, y canal público `/publicitar` sin registro con bandeja de difusiones en `/admin`.
- **PWA y push (RNF-04):** manifest instalable, service worker con precache del build, navegación offline con respaldo en `static/offline.html` y tema de la app. El cliente activa notificaciones desde `/cuenta` (`lib/push.ts` + `POST /push/suscripciones`), y el service worker muestra avisos y abre su destino; el backend también envía recordatorios de turnos. El cliente configura la anticipación del recordatorio (1 h a 3 días, 24 h por defecto) desde la misma tarjeta de `/cuenta`, y el comercio calcula su resumen por período (hasta un año) para descargarlo en PDF desde `/negocio`. Requiere backend con `VAPID_PRIVATE_KEY` y HTTPS (o `localhost`); en modo mock la suscripción se simula pero no hay envíos reales.
- **Dashboards:** Cliente (`/cuenta` — Mis Turnos / Favoritos), Comercio (`/negocio` — Mis turnos / Resumen / Calificaciones / Publicidades / Mi ficha / Horarios), Superadmin (`/admin` — Verificación / Comercios / Usuarios / Publicidades / Difusiones / Rubros / Reportes).
- **Extras:** tema claro/oscuro + color de acento personalizable, autenticación JWT (mock), validaciones consistentes, manejo de errores y 401 con logout automático.

**Estructura de rutas:**

```
src/routes/
  +page.svelte                         # Home: hero, buscador, categorías, comercios
  auth/login, auth/register            # Autenticación
  auth/recuperar, auth/reset           # Recuperación de contraseña
  comercios/+page.svelte               # Listado y búsqueda
  comercios/[id]/+page.svelte          # Ficha de comercio
  comercios/[id]/reservar/+page.svelte # Turnero
  cuenta/+page.svelte                  # Dashboard cliente
  negocio/+page.svelte                 # Dashboard comercio
  admin/+page.svelte                   # Panel superadmin
  publicitar/+page.svelte              # Pedido público de difusión (sin cuenta)
  mapa/+page.svelte                    # Mapa de comercios
```

---

## Stack Tecnológico

| Tecnología                   | Versión / Uso                                                                                                                                                                                              |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Svelte 5**                 | Runes (`$state`, `$derived`) — reactividad moderna                                                                                                                                                         |
| **SvelteKit 2**              | Framework full-stack; las páginas públicas (portada, directorio, ficha, privacidad, publicitar) se arman en el servidor (SSR, `lib/ssr.ts`) y las de sesión en el navegador; PWA con service worker nativo |
| **Tailwind CSS v4**          | Estilos con tokens de marca en `src/routes/layout.css` (`@theme`)                                                                                                                                          |
| **TypeScript**               | Tipado estricto                                                                                                                                                                                            |
| **Lucide Icons**             | Iconografía (`@lucide/svelte`)                                                                                                                                                                             |
| **Vite 8**                   | Bundler y dev server                                                                                                                                                                                       |
| **Vitest + Testing Library** | Tests unitarios, de componentes y de pantallas (`jsdom`)                                                                                                                                                   |
| **Playwright**               | Tests E2E de los flujos críticos (reserva, verificación, navegación y roles)                                                                                                                               |

---

## Desarrollo y Tests

```bash
npm run check         # svelte-check
npm test              # una corrida (Vitest)
npm run test:watch    # modo interactivo
npm run test:coverage # reporte HTML en coverage/
npm run test:e2e      # Playwright contra el build de preview
```

Estado actual: **618 tests unitarios en 44 archivos** (Vitest, cobertura de líneas 87 %) y **12 escenarios E2E** en Chromium (Playwright; el de compatibilidad corre además en Firefox, Safari y dos móviles). Para los E2E: `npx playwright install` y `PLAYWRIGHT_BASE_URL=http://localhost:5173 npm run test:e2e` con el front levantado en modo mock.

Los tests no dependen del `.env` local: `src/tests/setup.ts` mockea `PUBLIC_API_URL` y `PUBLIC_MOCK_MODE`, y cada pantalla se prueba contra `api` simulado (`vi.mock('$lib/api')`). Cobertura incluye `src/lib/**` y `src/routes/**`.

---

## Autor

Proyecto Final — Desarrollo de Software — UTN FRTL — Trenque Lauquen (2026).

Frontend por **Tomas Blanco** — [tl360-frontend](https://github.com/TomasBlanco01/tl360-frontend).

> Backend en Rust/Axum (`tl360-backend`) se entrega en etapa posterior y no forma parte de este repositorio.
