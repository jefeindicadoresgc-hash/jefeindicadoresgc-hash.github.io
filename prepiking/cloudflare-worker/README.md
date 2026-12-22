# Activar Lepa + Google Search + Gemini (Gratis y Seguro en 2 minutos)

Tu clave de Gemini **nunca debe ir en GitHub Pages** (Google la revoca automáticamente si aparece en código público). Este Worker gratuito de Cloudflare actúa como puente seguro (hasta **100,000 consultas gratis al día**) y activa **Google Search Grounding** para que Lepa busque en vivo en Google y te responda como asistente de postventa Hyundai.

## Pasos rápidos
1. Obtén tu clave gratuita en **Google AI Studio**: https://aistudio.google.com/apikey
2. Entra a **Cloudflare Workers** (cuenta gratuita): https://dash.cloudflare.com → **Workers & Pages** → **Create** → **Create Worker** (ej. nombre `lepa-gemini`).
3. Haz clic en **Edit code**, borra el código de ejemplo, pega todo el contenido de `lepa-gemini-worker.js` y pulsa **Deploy**.
4. Ve a **Settings → Variables and Secrets → Add**:
   - **Type:** Secret · **Name:** `GEMINI_API_KEY` · **Value:** *(pega tu clave de Google AI Studio)*.
   - *(Opcional)* **Type:** Text · **Name:** `ALLOWED_ORIGINS` · **Value:** `https://jefeindicadoresgc-hash.github.io`
5. Copia la URL de tu Worker (ej. `https://lepa-gemini.tu-usuario.workers.dev`) y pégala en la línea `LEPA_GEMINI_ENDPOINT_DEFAULT` de:
   - `js/lepa/lepa-gemini.js`
   - `CRM/js/lepa/lepa-gemini.js`
   *(También puedes probarla directo desde la pestaña **Lepa 🐢** dentro del CRM/Prepiking pegando la URL sin editar código).*
