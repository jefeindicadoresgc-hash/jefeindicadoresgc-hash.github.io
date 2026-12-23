// ============================================================================
// AVISO DE NOVEDADES Y MEJORAS (LECTURA ÚNICA CON CONFIRMACIÓN)
// Estado actual: DESACTIVADO (AVISO_NOVEDADES_ACTIVO = false)
// ============================================================================

export const AVISO_NOVEDADES_ACTIVO = false;
export const VERSION_AVISO_NOVEDADES = "v2026_12_21";

const CONTENIDO_POR_ROL = {
    asesor: {
        titulo: "Novedades y Mejoras en tu Tablero",
        subtitulo: "Asesores de Servicio · Hyundai Coatzacoalcos",
        puntos: [
            {
                titulo: "Nuevo botón ⚡ Adic. y apartado Adicionales",
                texto: "Registra los trabajos y refacciones adicionales vendidos desde cada cita (precargando la cotización de Refacciones de ese VIN o agregando conceptos manuales). Esto descuenta existencias en Refacciones en tiempo real y lleva tu historial en el menú Adicionales."
            },
            {
                titulo: "Envío automático a Progreso de Trabajo",
                texto: "Al registrar un adicional, puedes mandarlo directo al tablero de Taller como un trabajo nuevo independiente con los mismos datos de la unidad."
            },
            {
                titulo: "Estatus de Taller en vivo (Inicio y Fin)",
                texto: "La columna Estatus ahora muestra en tiempo real si la unidad está en Espera, Asignada, En proceso (hora de inicio) o Finalizada (inicio → fin), con el nombre del técnico al pasar el cursor."
            },
            {
                titulo: "Candado obligatorio al Entregar",
                texto: "Al cerrar una orden verás los adicionales registrados y se te preguntará si hubo algún adicional cotizado que no se vendió; si hubo rechazo, deberás registrarlo en Venta Perdida antes de entregar."
            },
            {
                titulo: "Términos actualizados en Cotización",
                texto: "El presupuesto de Refacciones ya incluye la cláusula 8 de no cancelación una vez pagada la refacción o el anticipo."
            }
        ]
    },
    citas: {
        titulo: "Novedades en Control de Citas",
        subtitulo: "Control de Citas · Hyundai Coatzacoalcos",
        puntos: [
            {
                titulo: "Año del vehículo sincronizado con Refacciones",
                texto: "Al subir el Prepiking, el sistema ahora detecta y guarda automáticamente el año modelo desde el VIN para agilizar la validación de piezas en Refacciones."
            },
            {
                titulo: "CRM: Fecha de Venta y Citas Efectivas automáticas",
                texto: "En el CRM de Citas ahora puedes ver la Fecha de Venta en Primer Servicio al abrir Gestionar, y las Citas Efectivas del mes se cruzan automáticamente desde Main sin tener que volver a subir archivos."
            }
        ]
    },
    crm: {
        titulo: "Novedades en CRM de Citas",
        subtitulo: "CRM Postventa · Hyundai Coatzacoalcos",
        puntos: [
            {
                titulo: "Fecha de Venta en Primer Servicio",
                texto: "Al abrir el botón Gestionar en un cliente de Primer Servicio ahora verás visible la Fecha de Venta del vehículo (guardada exacta en nuevas cargas y calculada automáticamente para registros anteriores)."
            },
            {
                titulo: "Citas Efectivas sincronizadas en automático",
                texto: "Cuando se cargan Órdenes Facturadas y Sábana de Asesores del mismo mes en Main, el cruce de Citas Efectivas se aplica automáticamente en el CRM sin tener que volver a subir los archivos."
            }
        ]
    }
};

function claveStorage(rol, usuarioId) {
    const u = String(usuarioId || rol || "USR").toUpperCase().replace(/[^A-Z0-9_]/g, "");
    return `hyundai_aviso_novedades_${VERSION_AVISO_NOVEDADES}_${rol}_${u}`;
}

function escapar(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function renderizarModalNovedades({ rol, usuarioId, forzar = false }) {
    const info = CONTENIDO_POR_ROL[rol];
    if (!info) return;

    const key = claveStorage(rol, usuarioId);
    if (!forzar) {
        try {
            if (localStorage.getItem(key) === "confirmado") return;
        } catch { /* sin storage */ }
    }

    document.getElementById("modalAvisoNovedadesGlobal")?.remove();

    const listaHtml = info.puntos.map(p => `
        <li style="margin-bottom:10px; line-height:1.45;">
            <strong style="color:#181818;">${escapar(p.titulo)}:</strong>
            <span style="color:#46423a;">${escapar(p.texto)}</span>
        </li>
    `).join("");

    document.body.insertAdjacentHTML("beforeend", `
        <div id="modalAvisoNovedadesGlobal" class="fondo-modal" style="position:fixed; inset:0; background:rgba(15,23,42,0.52); display:flex; align-items:center; justify-content:center; padding:18px; z-index:10120;">
            <div class="caja-modal" style="width:100%; max-width:540px; background:#ffffff; border:1px solid #dfd9c8; border-radius:18px; padding:24px 26px; box-shadow:0 20px 46px rgba(0,0,0,0.22);">
                <div style="display:flex; align-items:center; gap:10px; margin-bottom:6px;">
                    <span style="display:inline-flex; align-items:center; justify-content:center; width:34px; height:34px; border-radius:10px; background:#ece8dc; font-size:1.1rem;">✨</span>
                    <div>
                        <h3 style="margin:0; font-size:1.12rem; color:#181818;">${escapar(info.titulo)}</h3>
                        <div style="font-size:0.74rem; color:#5c5950; margin-top:2px;">${escapar(info.subtitulo)}</div>
                    </div>
                </div>

                <ul style="margin:14px 0 18px 0; padding-left:18px; font-size:0.86rem;">
                    ${listaHtml}
                </ul>

                <div style="display:flex; justify-content:flex-end; align-items:center; gap:10px; border-top:1px solid #dfd9c8; padding-top:14px;">
                    <button type="button" id="btnConfirmarAvisoNovedades" class="btn-oscuro" style="height:40px; padding:0 22px; border:none; border-radius:999px; background:#181818; color:#ffffff; font-weight:700; font-size:0.86rem; cursor:pointer;">
                        ✓ Entendido, continuar
                    </button>
                </div>
            </div>
        </div>
    `);

    document.getElementById("btnConfirmarAvisoNovedades")?.addEventListener("click", () => {
        if (!forzar) {
            try { localStorage.setItem(key, "confirmado"); } catch { /* cuota */ }
        }
        document.getElementById("modalAvisoNovedadesGlobal")?.remove();
    });
}

export function inicializarAvisoNovedades({ rol, usuarioId = "" }) {
    window.previsualizarAvisoNovedades = () => renderizarModalNovedades({ rol, usuarioId, forzar: true });
    if (!AVISO_NOVEDADES_ACTIVO) return;
    setTimeout(() => renderizarModalNovedades({ rol, usuarioId, forzar: false }), 700);
}
