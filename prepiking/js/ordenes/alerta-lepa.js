// Alertas Lepa ligeras en Control de Órdenes (Tortuga con anteojos, sin animaciones pesadas)
import { dbOrdenes, ref, update } from "../core/firebase-ordenes.js";
import { escaparHtml } from "../core/utils-ordenes.js";
import { generarSvgTortugaMini } from "../lepa/lepa-avatar.js";

const SVG_LEPA_MINI = generarSvgTortugaMini("molesta", "olivo");

export function renderizarAlertaLepaAdmin(alertasMap) {
    const pendientes = Object.entries(alertasMap || {})
        .filter(([, a]) => a && !a.leida_miguel)
        .sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0));

    let widget = document.getElementById("lepa-alerta-admin-widget");
    if (pendientes.length === 0) {
        widget?.remove();
        return;
    }

    if (!widget) {
        widget = document.createElement("div");
        widget.id = "lepa-alerta-admin-widget";
        widget.className = "lepa-admin-alert";
        document.body.appendChild(widget);
    }

    const itemsHtml = pendientes.map(([ordenKey, a]) => `
        <div class="lepa-admin-item">
            <div class="lepa-admin-item-head">
                <strong>Orden ${escaparHtml(a.orden || ordenKey)}</strong>
                <span>Cita: ${escaparHtml(a.fecha_cita_dmy || a.fecha_cita || "")}</span>
            </div>
            <div class="lepa-admin-item-body">
                ${escaparHtml(a.cliente || "")} · Placas: <strong>${escaparHtml(a.placas || "S/P")}</strong> · ${escaparHtml(a.asesor || "")}
            </div>
            <div class="lepa-admin-item-motivo">⚠ ${escaparHtml(a.motivo || "No asistió a cita")}</div>
            <div style="text-align:right; margin-top:6px;">
                <button type="button" class="btn-pildora ord-btn-sm" data-lepa-ack="${escaparHtml(ordenKey)}">✓ Enterado</button>
            </div>
        </div>
    `).join("");

    widget.innerHTML = `
        <div class="lepa-admin-head">
            <div class="lepa-admin-avatar">${SVG_LEPA_MINI}</div>
            <div>
                <div class="lepa-admin-titulo">Lepa · Alerta de Cita Incumplida (${pendientes.length})</div>
                <div class="lepa-admin-sub">Unidades con refacción citada que no llegaron</div>
            </div>
            <button type="button" class="ord-btn-cerrar-x" id="lepa-admin-minimizar" title="Minimizar">−</button>
        </div>
        <div class="lepa-admin-lista" id="lepa-admin-lista">${itemsHtml}</div>
    `;

    widget.querySelector("#lepa-admin-minimizar")?.addEventListener("click", () => {
        widget.querySelector("#lepa-admin-lista")?.classList.toggle("oculto");
    });

    widget.querySelectorAll("[data-lepa-ack]").forEach(btn => {
        btn.addEventListener("click", (e) => {
            const key = e.currentTarget.dataset.lepaAck;
            update(ref(dbOrdenes, `alertas_admin_ordenes/${key}`), {
                leida_miguel: true,
                revisada_ts: Date.now()
            });
        });
    });
}

let presionCerradaEnSesion = false;

export function renderizarPresionOrdenesSinComentario({ ordenesSinCom, nombre, onFiltrarSinCom }) {
    const lista = Array.isArray(ordenesSinCom) ? ordenesSinCom : [];
    let widget = document.getElementById("lepa-presion-ordenes-widget");

    if (lista.length === 0 || presionCerradaEnSesion) {
        widget?.remove();
        return;
    }

    if (!widget) {
        widget = document.createElement("div");
        widget.id = "lepa-presion-ordenes-widget";
        widget.className = "lepa-admin-alert";
        document.body.appendChild(widget);
    }

    const top = [...lista].sort((a, b) => b.dias - a.dias).slice(0, 3);
    const resumenLista = top.map(o =>
        `• <strong>${escaparHtml(o.orden)}</strong> (${o.dias} días) — ${escaparHtml(o.nombre)}`
    ).join("<br>");
    const extra = lista.length > 3 ? `<div style="margin-top:3px; color:var(--texto-secundario);">…y ${lista.length - 3} orden(es) más sin comentario.</div>` : "";

    widget.innerHTML = `
        <div class="lepa-admin-head">
            <div class="lepa-admin-avatar">${SVG_LEPA_MINI}</div>
            <div>
                <div class="lepa-admin-titulo">Lepa · ${lista.length} orden(es) ≥ 3 días sin comentar</div>
                <div class="lepa-admin-sub">${escaparHtml(nombre)}, actualiza el comentario para no atrasar seguimiento</div>
            </div>
            <button type="button" class="ord-btn-cerrar-x" id="lepa-presion-cerrar" title="Ocultar aviso">✕</button>
        </div>
        <div class="lepa-admin-lista">
            <div class="lepa-admin-item">
                <div class="lepa-admin-item-body">${resumenLista}${extra}</div>
                <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:8px;">
                    <button type="button" class="btn-oscuro ord-btn-sm" id="lepa-presion-filtrar">Ver sin comentar</button>
                </div>
            </div>
        </div>
    `;

    widget.querySelector("#lepa-presion-cerrar")?.addEventListener("click", () => {
        presionCerradaEnSesion = true;
        widget.remove();
    });

    widget.querySelector("#lepa-presion-filtrar")?.addEventListener("click", () => {
        onFiltrarSinCom?.();
        presionCerradaEnSesion = true;
        widget.remove();
    });
}
