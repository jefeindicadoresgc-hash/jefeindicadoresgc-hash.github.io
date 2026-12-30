// ============================================================================
// CLOUDFLARE WORKER: PUENTE SEGURO LEPA ↔ GEMINI 2.5 FLASH + GOOGLE SEARCH
// Despliegue gratuito: 100,000 consultas/día · 0 exposición de API Key en GitHub
// ============================================================================
// VARIABLES DE ENTORNO EN CLOUDFLARE (Settings -> Variables and Secrets):
//   - GEMINI_API_KEY   (Secret) : Tu clave gratuita de https://aistudio.google.com/apikey
//   - ALLOWED_ORIGINS  (Texto)  : https://tablero-servicio-hyundai.web.app,https://tablero-servicio-hyundai.firebaseapp.com (opcional, * por defecto)
// ============================================================================

const MODEL_ID = "gemini-2.5-flash";

function corsHeaders(origin, env) {
    const allowed = String(env.ALLOWED_ORIGINS || "*").split(",").map(s => s.trim()).filter(Boolean);
    const allowOrigin = allowed.includes("*") || !origin
        ? "*"
        : (allowed.includes(origin) ? origin : allowed[0]);

    return {
        "Access-Control-Allow-Origin": allowOrigin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400"
    };
}

export default {
    async fetch(request, env) {
        const origin = request.headers.get("Origin") || "";
        const headers = corsHeaders(origin, env);

        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers });
        }

        if (request.method !== "POST") {
            return new Response(JSON.stringify({ error: "Usa POST con JSON { pregunta, rol, nombre }" }), {
                status: 405,
                headers: { ...headers, "Content-Type": "application/json" }
            });
        }

        if (!env.GEMINI_API_KEY) {
            return new Response(JSON.stringify({ error: "Falta configurar GEMINI_API_KEY en el Worker." }), {
                status: 500,
                headers: { ...headers, "Content-Type": "application/json" }
            });
        }

        try {
            const body = await request.json();
            const pregunta = String(body?.pregunta || "").trim().slice(0, 400);
            const rol = String(body?.rol || "Postventa Hyundai").trim().slice(0, 60);
            const nombre = String(body?.nombre || "compañero").trim().slice(0, 50);

            if (!pregunta) {
                return new Response(JSON.stringify({ error: "Pregunta vacía" }), {
                    status: 400,
                    headers: { ...headers, "Content-Type": "application/json" }
                });
            }

            const systemInstruction =
                `Eres Lepa, una tortuga tabasqueña sabia, amigable y práctica que apoya al equipo de postventa de Hyundai Coatzacoalcos (México). ` +
                `Actualmente estás ayudando a ${nombre} (área/rol: ${rol}). ` +
                `Responde en español de México de forma clara, amable, directa y útil en máximo 4 a 6 líneas (o viñetas cortas). ` +
                `Si la pregunta requiere datos actualizados (códigos OBD-II, especificaciones de vehículos Hyundai, tipos de aceite, mantenimiento, conceptos técnicos o información general), usa Google Search para responder con precisión. ` +
                `Evita inventar precios internos de agencia; si preguntan por un precio local, sugiere verificar el cotizador interno.`;

            const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_ID}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

            const geminiRes = await fetch(apiUrl, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    system_instruction: { parts: [{ text: systemInstruction }] },
                    contents: [{ role: "user", parts: [{ text: pregunta }] }],
                    tools: [{ google_search: {} }],
                    generationConfig: {
                        temperature: 0.4,
                        maxOutputTokens: 420
                    }
                })
            });

            const data = await geminiRes.json();
            if (!geminiRes.ok) {
                return new Response(JSON.stringify({ error: data?.error?.message || "Error consultando Gemini" }), {
                    status: 502,
                    headers: { ...headers, "Content-Type": "application/json" }
                });
            }

            const candidate = data?.candidates?.[0];
            const texto = (candidate?.content?.parts || [])
                .map(p => p.text || "")
                .join("\n")
                .trim();

            // Extraer fuentes verificadas de Google Search Grounding (máx. 3)
            const chunks = candidate?.groundingMetadata?.groundingChunks || [];
            const fuentes = [];
            const vistas = new Set();
            for (const ch of chunks) {
                const uri = ch?.web?.uri;
                const title = ch?.web?.title;
                if (uri && title && !vistas.has(uri)) {
                    vistas.add(uri);
                    fuentes.push({ titulo: title, url: uri });
                    if (fuentes.length >= 3) break;
                }
            }

            return new Response(JSON.stringify({
                ok: true,
                respuesta: texto || "No encontré una respuesta clara para esa consulta.",
                fuentes
            }), {
                status: 200,
                headers: { ...headers, "Content-Type": "application/json" }
            });
        } catch (err) {
            return new Response(JSON.stringify({ error: "Error interno del puente Gemini." }), {
                status: 500,
                headers: { ...headers, "Content-Type": "application/json" }
            });
        }
    }
};
