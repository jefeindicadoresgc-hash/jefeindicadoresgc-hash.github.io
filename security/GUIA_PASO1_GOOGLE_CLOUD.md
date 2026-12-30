# Guía Paso 1: Subir el Ecosistema a Google Cloud (Firebase Hosting)

Esta guía sube tu página a **Google Cloud (Firebase Hosting)** usando tu proyecto **`tablero-servicio-hyundai`**, con el link oficial:

- **Link principal:** `https://tablero-servicio-hyundai.web.app`

> Todos los módulos funcionan desde cualquier computadora o celular (con Wi-Fi o datos móviles) y con las **mismas claves de entrada** que tu equipo usa hoy.

---

## Tus nuevos links limpios (sustituyen a todos los de `github.io`)

| Módulo | Link corto | Link directo |
| --- | --- | --- |
| Portal de Inicio | `https://tablero-servicio-hyundai.web.app/` | `https://tablero-servicio-hyundai.web.app/` |
| Acceso / Prepiking | `https://tablero-servicio-hyundai.web.app/prepiking/` | `https://tablero-servicio-hyundai.web.app/prepiking/` |
| Control de Citas | `https://tablero-servicio-hyundai.web.app/citas` | `https://tablero-servicio-hyundai.web.app/prepiking/PRINCIPAL/citas.html` |
| Control de Órdenes | `https://tablero-servicio-hyundai.web.app/ordenes` | `https://tablero-servicio-hyundai.web.app/prepiking/PRINCIPAL/ordenes.html` |
| CRM Retención | `https://tablero-servicio-hyundai.web.app/crm` | `https://tablero-servicio-hyundai.web.app/prepiking/CRM/` |
| App Móvil Asesores | `https://tablero-servicio-hyundai.web.app/movil-asesor/` | `https://tablero-servicio-hyundai.web.app/movil-asesor/` |
| Progreso Taller | `https://tablero-servicio-hyundai.web.app/taller` | `https://tablero-servicio-hyundai.web.app/progreso_trabajo/` |
| Cotizador Refacciones | `https://tablero-servicio-hyundai.web.app/refacciones` | `https://tablero-servicio-hyundai.web.app/cotizador-refacciones/` |
| Seguimiento PSFU | `https://tablero-servicio-hyundai.web.app/psfu` | `https://tablero-servicio-hyundai.web.app/PSFU/` |
| **KPI Gerencia (PC)** | `https://tablero-servicio-hyundai.web.app/kpi` | `https://tablero-servicio-hyundai.web.app/erick-kpi_hyundai/` |
| **App Gerencia (Celular)** | `https://tablero-servicio-hyundai.web.app/movil/` | `https://tablero-servicio-hyundai.web.app/movil/` |
| App Encargado de Taller | `https://tablero-servicio-hyundai.web.app/encargado-movil` | `https://tablero-servicio-hyundai.web.app/movil-encargado/` |
| App Mecánicos / Técnicos | `https://tablero-servicio-hyundai.web.app/mecanico-movil` | `https://tablero-servicio-hyundai.web.app/movil-mecanico/` |
| App Almacén / Refacciones | `https://tablero-servicio-hyundai.web.app/refacciones-movil` | `https://tablero-servicio-hyundai.web.app/movil-refacciones/` |
| App Garantías | `https://tablero-servicio-hyundai.web.app/garantias-movil` | `https://tablero-servicio-hyundai.web.app/movil-garantias/` |
| App Admin Órdenes | `https://tablero-servicio-hyundai.web.app/administrador-movil` | `https://tablero-servicio-hyundai.web.app/movil-administrador/` |
| App Siniestros | `https://tablero-servicio-hyundai.web.app/siniestros-movil` | `https://tablero-servicio-hyundai.web.app/movil-siniestros/` |

---

## Paso a Paso para subirlo (3 minutos)

### 1. Abrir PowerShell en tu carpeta del proyecto
Abre PowerShell y ve a tu carpeta:

```powershell
cd C:\Users\gerencia0011\Desktop\jefeindicadoresgc-hash.github.io
```

### 2. Iniciar sesión con tu cuenta de Google (donde está `tablero-servicio-hyundai`)
*(Usamos `firebase.cmd` porque en Windows PowerShell evita el bloqueo de scripts)*

```powershell
firebase.cmd login
```
- Se abrirá tu navegador para elegir tu cuenta de Google y dar clic en **Permitir**.
- Si ya habías iniciado sesión antes, te dirá `Already logged in as ...`.

### 3. Verificar que el proyecto activo sea `tablero-servicio-hyundai`
```powershell
firebase.cmd use tablero-servicio-hyundai
```

### 4. Subir el sitio a Google Cloud (Firebase Hosting)
```powershell
firebase.cmd deploy --only hosting
```
- Al terminar (tarda ~15–30 segundos), te mostrará:
  `Hosting URL: https://tablero-servicio-hyundai.web.app`
- Nota: `firebase.json` excluye automáticamente `tests/`, `security/`, archivos `.xlsx`, `.py`, `.md` y `.git/` para que **jamás** se suban archivos internos.

### 5. Probar desde tus datos del celular
1. Apaga el Wi-Fi de tu celular (usa datos móviles).
2. Abre `https://tablero-servicio-hyundai.web.app/movil/` y `https://tablero-servicio-hyundai.web.app/prepiking/`.
3. Si tienes el icono guardado en la pantalla de inicio de tu celular (PWA), borra el viejo de `github.io` y agrega a pantalla de inicio el nuevo de `tablero-servicio-hyundai.web.app`.

---

## Paso 6 (Opcional pero muy recomendado): Volver Privado tu código en GitHub

Una vez que comprobaste que todo abre perfecto en `https://tablero-servicio-hyundai.web.app`:

1. Entra a tu repositorio en GitHub → **Settings** → **Pages** → en *Branch* selecciona **None** y guarda (esto apaga el link viejo de `github.io`).
2. En el mismo **Settings** baja hasta **Danger Zone** → **Change repository visibility** → elige **Make private**.
   - Tu respaldo de código en GitHub sigue funcionando igual, pero **nadie en internet podrá ver tus archivos**.
3. Si tienes repositorios viejos (`inicial-de-citas`, `control-de-ordenes`), repite lo mismo para apagar sus Pages y hacerlos privados.
4. Si usas el Worker de Cloudflare para LEPA + Gemini, entra a Cloudflare → tu Worker → **Settings → Variables** y cambia `ALLOWED_ORIGINS` a:
   `https://tablero-servicio-hyundai.web.app,https://tablero-servicio-hyundai.firebaseapp.com`

---

## Siguientes etapas (cuando tú nos indiques)
- **Etapa 2:** Sacar las contraseñas (`0520`, `2099`, `YCR`, `YCE`, técnicos) del código para que no se vean en F12 y agregar un panel **"Claves de Acceso"** dentro de tu KPI para cambiarlas tú mismo sin pedir correos a tu equipo.
- **Etapa 3:** Cerrar las reglas de las 4 bases de datos + App Check + restricción de API Keys por dominio en Google Cloud Console.
