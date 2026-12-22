// ============================================================================
// ARCHIVO: /JS/graficas_ayuda.js
// OBJETIVO: Subtítulos claros, origen de datos y guía desplegable ("Cómo leerla")
//           para las 23 gráficas de la aplicación, con soporte dinámico por modo.
// ============================================================================

(function () {
    const CATALOGO_AYUDA_GRAFICAS = {
        // #region 1. KPI EJECUTIVO (DASHBOARD)
        termometro: {
            default: {
                resumen: 'Mide si las 6 áreas clave van al ritmo esperado para el día de hoy.',
                queMuestra: 'El porcentaje de avance actual de Rentabilidad, Refacciones (Ventas y Compras), Asesores, Mantenimientos y Órdenes Normales comparado con los días hábiles transcurridos del mes.',
                fuente: 'Combina automáticamente el Reporte de Ventas cargado en Rentabilidad, los datos en vivo de la App Refacciones, la Sábana de Asesores y el control de Órdenes Facturadas.',
                comoLeer: [
                    'La línea vertical punteada ("HOY") indica el porcentaje mínimo que deberías llevar hoy según los días laborales (lunes a sábado) transcurridos.',
                    'Barra verde: el área va igual o por encima del ritmo esperado.',
                    'Barra roja: el área va rezagada respecto al avance del mes y requiere atención.'
                ]
            }
        },
        proyeccion: {
            default: {
                resumen: 'Estima con cuánta utilidad cerraría la agencia si mantiene el ritmo actual.',
                queMuestra: 'Compara 4 cifras clave de Rentabilidad: la utilidad real acumulada, lo que debería llevarse hoy, la proyección al cierre del mes y la meta mensual total.',
                fuente: 'Reporte de Ventas cargado en la vista Rentabilidad, el Objetivo Mensual ($) configurado y los días hábiles (L-S) definidos en Citas y Retención.',
                comoLeer: [
                    'Compara "Utilidad Acumulada" (negro) contra "Esperado a Hoy" (gris claro) para ver si vas arriba o abajo hoy.',
                    'La barra "Proyección Cierre" se pinta verde si al ritmo diario actual lograrías superar la Meta del Mes, o roja si te quedarías corto.'
                ]
            }
        },
        dash_asesores: {
            default: {
                resumen: 'Compara lo que lleva vendido cada asesor contra su meta mensual.',
                queMuestra: 'Venta autorizada real frente al objetivo individual de cada asesor de servicio.',
                fuente: 'Sábana de Asesores (archivos Excel de comisiones cargados) y objetivos configurados en Asesores y Comisiones.',
                comoLeer: [
                    'Barra gris claro = meta mensual del asesor; barra negra = venta acumulada real.',
                    'Pasa el cursor sobre cualquier asesor para ver el monto exacto y su porcentaje de alcance.'
                ]
            }
        },
        dash_taller: {
            default: {
                resumen: 'Muestra cómo se reparten los trabajos del taller por tipo de servicio.',
                queMuestra: 'Proporción de órdenes atendidas entre Mantenimiento preventivo, Reparación y Diagnóstico en el periodo.',
                fuente: 'Tablero en vivo del módulo Taller (base de datos de productividad de técnicos).',
                comoLeer: [
                    'Cada color representa un tipo de trabajo: negro (Mantenimiento), ámbar (Reparación) y verde (Diagnóstico).',
                    'Pasa el cursor por cada segmento para ver la cantidad exacta de trabajos y su porcentaje del total.'
                ]
            }
        },
        // #endregion

        // #region 2. RENTABILIDAD
        rentabilidad: {
            total: {
                resumen: 'Evolución diaria de las ventas sin IVA acumuladas contra la meta del mes.',
                queMuestra: 'El recorrido día a día (lunes a sábado) de la venta real total de la agencia comparada con la meta ideal y la proyección al cierre.',
                fuente: 'Excel de Reporte de Ventas cargado en esta pantalla y los cortes diarios guardados del mes seleccionado (botón Guardar Mes).',
                comoLeer: [
                    'Línea negra punteada: camino ideal que debería seguir la venta para llegar al 100% al final del mes.',
                    'Línea sólida (verde o roja): venta real acumulada sin IVA según tus cortes guardados. Verde = arriba del objetivo; roja = abajo.',
                    'Línea punteada de color: estimación de cierre si se mantiene el ritmo del último corte.'
                ]
            },
            division_individual: {
                resumen: 'Evolución diaria de la división seleccionada contra su meta mensual.',
                queMuestra: 'Curva acumulada de venta sin IVA para una sola división (por ejemplo Aseguradoras, Garantías o Normal) frente a su objetivo específico.',
                fuente: 'Excel de Reporte de Ventas cargado en Rentabilidad, los cortes diarios guardados y el objetivo asignado en la tabla superior.',
                comoLeer: [
                    'Si la línea sólida está por encima de la línea negra punteada, esa división va adelantada respecto al ritmo esperado del mes.',
                    'Usa el selector superior para volver a "Todas las divisiones" o inspeccionar otra área.'
                ]
            },
            divisiones: {
                resumen: 'Compara la venta sin IVA contra la meta de cada división de servicio.',
                queMuestra: 'Todas las áreas del taller (Aseguradoras, Garantías, Normal, Previas, Seminuevos e Internas) lado a lado frente a su objetivo.',
                fuente: 'Tabla de Rentabilidad generada con el Reporte de Ventas cargado y los objetivos asignados por fila.',
                comoLeer: [
                    'Línea negra punteada = meta de cada división; línea continua = venta real sin IVA.',
                    'Punto verde: esa división ya alcanzó o superó su objetivo. Punto rojo: aún está por debajo de su meta.',
                    'Pasa el cursor sobre cada punto para ver la diferencia exacta en pesos y el porcentaje de alcance.'
                ]
            }
        },
        // #endregion

        // #region 3. REFACCIONES
        ref_tendencia: {
            semanal: {
                resumen: 'Cantidad de cotizaciones y dinero cotizado por semana (lunes a domingo).',
                queMuestra: 'Comportamiento semanal del volumen de cotizaciones realizadas en mostrador y taller junto con su valor total en pesos.',
                fuente: 'Cotizaciones registradas en tiempo real en la App de Refacciones (Firestore), filtradas por el periodo elegido arriba.',
                comoLeer: [
                    'Barras oscuras (eje izquierdo): número total de cotizaciones hechas en esa semana.',
                    'Línea verde (eje derecho): monto total en pesos ($) de todas las piezas cotizadas esa semana.'
                ]
            },
            diario: {
                resumen: 'Detalle día por día de cuántas cotizaciones se hicieron y por qué monto.',
                queMuestra: 'Desglose diario de cotizaciones emitidas y dinero cotizado dentro del periodo o semana seleccionada.',
                fuente: 'Cotizaciones registradas en tiempo real en la App de Refacciones (Firestore).',
                comoLeer: [
                    'Barras oscuras (eje izquierdo): cantidad de cotizaciones del día.',
                    'Línea verde (eje derecho): monto total cotizado ese día en pesos ($). Útil para detectar días pico o caídas.'
                ]
            }
        },
        ref_donuts: {
            default: {
                resumen: 'Control de ubicaciones en almacén (izq.) y origen de cotizaciones (der.).',
                queMuestra: 'Izquierda: cuántos números de parte tienen ubicación física registrada. Derecha: cómo se dividen las cotizaciones por tipo (Mostrador, Taller, etc.).',
                fuente: 'Catálogo de inventario, mapa de ubicaciones y cotizaciones en vivo de la App de Refacciones.',
                comoLeer: [
                    'Dona izquierda: verde = pieza ubicada; rojo = tiene stock físico pero SIN ubicación (prioridad acomodar); beige = agotada sin ubicación.',
                    'Dona derecha: muestra qué canal genera más cotizaciones en el periodo seleccionado.'
                ]
            }
        },
        // #endregion

        // #region 4. ASESORES Y COMISIONES
        ase_ventas: {
            montos: {
                resumen: 'Dinero vendido por cada asesor más cuánto le falta para llegar a su meta.',
                queMuestra: 'Barra combinada por asesor y total del equipo: parte de color = venta real acumulada; parte beige = faltante para completar la meta del mes.',
                fuente: 'Sábana de Asesores (Excel de comisiones autorizado por asesor) y objetivos mensuales configurados.',
                comoLeer: [
                    'La pequeña marca vertical negra sobre cada barra indica cuánto debería llevar vendido hoy ese asesor.',
                    'Verde = va en ritmo o por arriba de hoy; rojo = va atrasado respecto al avance del mes.',
                    'El texto a la derecha muestra el % logrado y cuánto falta (-) o sobra (+) para la meta total.'
                ]
            },
            alcance: {
                resumen: 'Porcentaje de cumplimiento de meta de cada asesor frente al día de hoy.',
                queMuestra: 'Qué porcentaje de su objetivo mensual ha completado cada asesor y el equipo completo.',
                fuente: 'Sábana de Asesores (venta autorizada) comparada contra los objetivos mensuales y los días hábiles transcurridos.',
                comoLeer: [
                    'Línea negra ("HOY") = porcentaje que deberían llevar hoy; línea verde ("META 100%") = meta completa del mes.',
                    'Barra verde: va en ritmo o superó la meta. Barra roja: está debajo del porcentaje esperado hoy.'
                ]
            }
        },
        ase_recepcion: {
            default: {
                resumen: 'Autos recibidos por cada asesor según tipo de trabajo y autos sin entregar.',
                queMuestra: 'Cuántos vehículos recibió cada asesor en el mes divididos en Servicio, Diagnóstico, Reparación y cuántos quedaron en Sleeping Over.',
                fuente: 'Registro en vivo de la App de Citas y Prepiking para el mes seleccionado.',
                comoLeer: [
                    'Cada asesor tiene 4 barras: negro (Servicio), azul (Diagnóstico), verde (Reparación) y naranja (Sin entregar de días previos / Sleeping Over).',
                    'Sleeping Over significa vehículos que pasaron de un día a otro sin cerrarse; entre más bajo sea el número naranja, mejor flujo tiene el asesor.',
                    'Usa el botón "Sleeping Over" arriba a la derecha para ver la lista exacta de vehículos rezagados.'
                ]
            }
        },
        ase_kpi_ref: {
            unidades: {
                resumen: 'Piezas o kits vendidos por cada asesor frente a la meta mensual del equipo.',
                queMuestra: 'Compara por cada refacción/kit clave: la Meta del mes, el Total logrado por el equipo y cuántas unidades vendió cada asesor.',
                fuente: 'Conceptos KPI memorizados desde la Sábana de Asesores (Excel) y metas configuradas en la pestaña Configuración.',
                comoLeer: [
                    'Barra beige = objetivo mensual; barra negra = suma total del equipo; barras de colores = aporte individual de cada asesor.',
                    'Si el número arriba de la barra negra es verde, el equipo ya cumplió la meta; si es rojo, todavía falta para llegar.'
                ]
            },
            alcance: {
                resumen: 'Porcentaje de avance de cada producto KPI comparado contra hoy y el 100%.',
                queMuestra: 'Qué tan cerca está cada concepto de refacciones (ej. aceites, kits, paquetes) de cumplir su objetivo mensual.',
                fuente: 'Total de unidades registradas en Sábana de Asesores dividido entre el objetivo configurado en Configuración.',
                comoLeer: [
                    'Verde = ya superó el 100% de la meta; ámbar = va bien para el día de hoy pero aún no llega al 100%; rojo = va por debajo del ritmo de hoy.',
                    'A la derecha de cada barra ves el porcentaje y las piezas logradas frente a la meta (ej. 18/25).'
                ]
            },
            penetracion: {
                resumen: 'En qué porcentaje de sus servicios cada asesor logra vender cada producto.',
                queMuestra: 'Efectividad de venta adicional por asesor: divide cuántas piezas vendió de un KPI entre el total de servicios que atendió.',
                fuente: 'Cruza los KPIs de refacciones contra el conteo de servicios de mantenimiento de cada asesor (Sábana de Asesores).',
                comoLeer: [
                    'Un 40% significa que en 4 de cada 10 servicios atendidos, ese asesor logró incluir el producto.',
                    'Sirve para comparar equitativamente a los asesores aunque uno reciba más autos que otro.'
                ]
            }
        },
        ase_servicios: {
            asesor: {
                resumen: 'Mantenimientos hechos por kilometraje (10 mil a 100 mil+ km) por asesor.',
                queMuestra: 'Cuántos servicios de cada kilometraje atendió cada asesor, junto con una línea roja que muestra la suma total del taller.',
                fuente: 'Conteo de facturas de mantenimiento (Mano de Obra) extraído automáticamente de la Sábana de Asesores.',
                comoLeer: [
                    'Cada barra de color corresponde a un asesor; la línea roja punteada une el total de servicios del taller en cada kilometraje.',
                    'Ayuda a ver qué kilometrajes tienen más carga de trabajo y cómo se reparten entre asesores.'
                ]
            },
            retencion: {
                resumen: 'Curva para ver hasta qué kilometraje siguen regresando los clientes al taller.',
                queMuestra: 'Total de servicios del taller desde 10,000 km hasta 100,000+ km con una línea de tendencia y el promedio por categoría.',
                fuente: 'Conteo total de servicios de mantenimiento facturados en el mes (Sábana de Asesores).',
                comoLeer: [
                    'Barras oscuras = kilometrajes iniciales (10k–30k); azules = intermedios (40k–60k); ámbar = altos (70k+).',
                    'Si las barras caen bruscamente después de 30k o 40k km, indica que los clientes dejan de regresar después de los primeros años.',
                    'La línea gris punteada muestra el promedio por categoría.'
                ]
            }
        },
        // #endregion

        // #region 5. VENTAS PERDIDAS
        vp_asesores: {
            default: {
                resumen: 'Cuántas ventas perdidas tiene cada asesor y en qué estatus de seguimiento están.',
                queMuestra: 'Órdenes donde el cliente rechazó alguna refacción o trabajo, divididas por asesor y por avance de recuperación.',
                fuente: 'Registros en vivo de Prepiking (rechazos capturados por los asesores y su bitácora de seguimiento).',
                comoLeer: [
                    'Cada barra se apila por colores: verde (Recuperada), azul (En seguimiento), rojo (Sin contacto aún) y gris (Perdida definitiva).',
                    'Arriba de cada barra aparece el total de órdenes y el porcentaje recuperado.',
                    'Entre menos rojo ("Sin contacto") tenga un asesor, mejor seguimiento está dando.'
                ]
            }
        },
        vp_sin_stock: {
            default: {
                resumen: 'Piezas más rechazadas separando cuáles se perdieron por falta de stock.',
                queMuestra: 'Ranking de las refacciones que más ventas perdidas generan, distinguiendo si faltaban en almacén o si el cliente rechazó por otro motivo.',
                fuente: 'Rechazos registrados en Prepiking dentro del periodo y filtros activos (asesor/modelo).',
                comoLeer: [
                    'Parte roja = rechazos porque no había existencia en Refacciones (prioridad para pedir a almacén).',
                    'Parte gris = rechazos por otros motivos (precio, falta de tiempo, etc.).',
                    'Puedes cambiar a las pestañas "No. Parte" o "Tabla" para copiar el pedido sugerido.'
                ]
            }
        },
        vp_motivos: {
            motivos: {
                resumen: 'Por qué razón principal los clientes rechazan las refacciones o trabajos.',
                queMuestra: 'Porcentaje y cantidad de piezas perdidas agrupadas por el motivo capturado (Sin existencia, Presupuesto, Falta de tiempo, Lo pospuso).',
                fuente: 'Motivos seleccionados por los asesores al registrar una venta perdida en Prepiking.',
                comoLeer: [
                    'Cada barra va de 0% a 100% y muestra dentro su porcentaje y cantidad de piezas.',
                    'La barra roja ("Sin existencia en almacén") es interactiva: dale clic para filtrar toda la pantalla y ver solo casos por falta de stock.'
                ]
            },
            categorias: {
                resumen: 'Qué tipos o familias de refacciones son las más rechazadas por los clientes.',
                queMuestra: 'Top de categorías de piezas/trabajos (frenos, filtros, llantas, suspensión, etc.) con más rechazos en el periodo.',
                fuente: 'Rechazos registrados en Prepiking agrupados por categoría de pieza.',
                comoLeer: [
                    'Las categorías de arriba son las que más dinero u oportunidades están dejando ir.',
                    'El número a la derecha muestra cuántas piezas se rechazaron y qué porcentaje representan del total.'
                ]
            }
        },
        vp_modelos: {
            modelos: {
                resumen: 'Qué modelos de vehículos Hyundai acumulan más rechazos en el periodo.',
                queMuestra: 'Ranking de modelos con más órdenes con venta perdida y su porcentaje de incidencia respecto a los autos recibidos de ese modelo.',
                fuente: 'Cruza los vehículos recibidos y los rechazos registrados en Prepiking durante el periodo seleccionado.',
                comoLeer: [
                    'El número a la derecha muestra las órdenes perdidas y entre paréntesis qué % de los autos recibidos de ese modelo tuvieron rechazo.',
                    'Interactiva: haz clic en cualquier modelo para filtrar toda la pantalla y ver sus números de parte prioritarios.'
                ]
            },
            tendencia: {
                resumen: 'Cuántas ventas perdidas ocurrieron cada día y cuántas fueron por falta de stock.',
                queMuestra: 'Evolución diaria de las órdenes con venta perdida frente a las que tuvieron algún faltante de almacén.',
                fuente: 'Fechas de registro de rechazos en Prepiking dentro del mes o semana seleccionada.',
                comoLeer: [
                    'Barras oscuras = total de órdenes con venta perdida en ese día.',
                    'Línea roja = cuántas de esas órdenes tuvieron al menos una pieza sin existencia en Refacciones.'
                ]
            }
        },
        vp_partes_carro: {
            default: {
                resumen: 'Números de parte más cotizados por asesores de servicio para este modelo.',
                queMuestra: 'Top de refacciones exactas (por número de parte) que más cotiza Taller para el vehículo seleccionado, separando las que no tenían stock.',
                fuente: 'Cotizaciones de Taller/Servicio en la App de Refacciones (excluye ventas de Mostrador) cruzadas con el modelo filtrado.',
                comoLeer: [
                    'Rojo = piezas cotizadas sin existencia en almacén (agotadas o en pedido pendiente BO). Azul = piezas que sí había en stock.',
                    'Las filas con más rojo arriba son las candidatas más urgentes para surtir en almacén.'
                ]
            }
        },
        vp_detalle_asesor: {
            categoria: {
                resumen: 'Compara entre asesores qué categorías de piezas se les rechazan más.',
                queMuestra: 'Cantidad de piezas rechazadas por categoría (frenos, afinación, etc.) con una barra por cada asesor.',
                fuente: 'Detalle de órdenes con venta perdida de Prepiking aplicando todos los filtros superiores.',
                comoLeer: [
                    'Cada color representa a un asesor distinto (puedes ver la leyenda arriba a la derecha).',
                    'Permite detectar si un asesor tiene más rechazos en cierta familia de trabajos que el resto.'
                ]
            },
            rezago: {
                resumen: 'Mide qué tan antiguas son las ventas perdidas sin contactar por cada asesor.',
                queMuestra: 'Clasifica las órdenes de cada asesor por antigüedad sin contacto (0–2 días, 3–6 días, +7 días) más las que están en seguimiento o ya recuperadas.',
                fuente: 'Fecha de entrega y estatus de seguimiento registrados en Prepiking.',
                comoLeer: [
                    'Pon atención especial en "Alerta (3–6 días)" y "Crítico (+7 días)": son clientes que aún nadie ha contactado para recuperar la venta.',
                    'Usa el botón "Tabla" arriba a la derecha para ver cliente, teléfono y bitácora de cada orden.'
                ]
            }
        },
        // #endregion

        // #region 6. CITAS Y RETENCIÓN
        citas_diarias: {
            default: {
                resumen: 'Citas programadas por día (hasta hoy, sin Sin Cita) filtrables por semana y tipo de servicio.',
                queMuestra: 'Cantidad diaria de citas agendadas comparada contra el rango ideal configurable en el botón de filtros.',
                fuente: 'Citas programadas (excluyendo Sin Cita y días futuros) registradas en la App de Citas / Prepiking.',
                comoLeer: [
                    'Usa el botón "⚙" para filtrar por Mes/Semana, elegir Todos / Solo Mantenimientos / Reparación y Diagnóstico, y ajustar el Rango Ideal (Mín–Máx).',
                    'Punto azul = día dentro de tu rango ideal; punto rojo = abajo del mínimo o arriba del máximo.'
                ]
            }
        },
        noshow_diarios: {
            default: {
                resumen: 'Porcentaje real (%) de citas programadas que no asistieron cada día y promedio por día de la semana.',
                queMuestra: 'Proporción justa de inasistencias (No Show ÷ Citas del día × 100%) sincronizada con los filtros de Control de Citas, más el % acumulado de todos los Lunes, Martes, Miércoles, Jueves, Viernes y Sábados.',
                fuente: 'Citas programadas hasta hoy marcadas como No Show en la App de Citas / Prepiking.',
                comoLeer: [
                    'La tira superior muestra qué días de la semana (Lun–Sáb) tienen mayor % histórico de inasistencia en el mes.',
                    'Línea verde punteada = meta del 5%. Puntos verdes ≤ 5%; puntos rojos > 5%. Pasa el cursor para ver el conteo exacto (ej. 3 de 12 citas).'
                ]
            }
        },
        sleeping_diarios: {
            default: {
                resumen: 'Unidades que durmieron en taller cada noche (Mantenimiento vs. Rep./Diag.) y qué carros exactos fueron.',
                queMuestra: 'Ocupación real nocturna día por día para detectar si es el mismo vehículo acumulando varios días o son unidades distintas.',
                fuente: 'Cruce en vivo de unidades abiertas (citas_diarias) y entregadas con ≥ 1 día de estancia (historial_completado).',
                comoLeer: [
                    'Azul = Mantenimientos; Ámbar = Reparaciones y Diagnósticos. Pasa el cursor sobre cualquier barra para ver las placas y el día de estancia de cada carro.',
                    'Revisa abajo las 2 tablas exclusivas (Mantenimientos vs. Rep./Diag.) para ver fecha de ingreso, salida y días totales en taller.'
                ]
            }
        },
        motivos_noshow: {
            default: {
                resumen: 'Principales motivos de inasistencia mostrando cuántos sí se lograron reagendar vs. cuántos se perdieron.',
                queMuestra: 'Cada barra agrupa las citas No Show por motivo y las divide en Reagendadas (verde) y Perdidas sin reagendar (rojo).',
                fuente: 'Motivo de No Show y estatus de reagendamiento capturados en Control de Citas / Prepiking.',
                comoLeer: [
                    'Verde = clientes rescatados que sí reagendaron cita; Rojo = citas perdidas que ya no volvieron a agendar.',
                    'El texto al final de cada barra muestra el total y cuántos se reagendaron.'
                ]
            }
        },
        // #endregion

        // #region 7. AUDITORÍA CITAS
        aud_horas: {
            default: {
                resumen: 'Actividad hora por hora del área de citas y en qué horario hubo alertas.',
                queMuestra: 'Todas las llamadas o gestiones registradas en cada franja de una hora, separadas por resultado, junto con las alertas automáticas detectadas.',
                fuente: 'Bitácora automática de auditoría registrada por la App de Citas (Firestore CRM) para la fecha elegida.',
                comoLeer: [
                    'Barras apiladas: verde = Citas Agendadas, negro = Seguimientos, rojo = Clientes Perdidos.',
                    'Línea naranja con puntos rojos: indica cuántas alertas (banderas rojas) saltaron en esa hora.',
                    'Interactiva: haz clic en cualquier barra de hora para abrir la bitácora detallada de esos movimientos.'
                ]
            }
        },
        aud_alertas: {
            default: {
                resumen: 'Resumen de alertas automáticas que detectan capturas inusuales en citas.',
                queMuestra: 'Conteo del día de los 4 tipos de banderas rojas que el sistema detecta automáticamente en la operación de citas.',
                fuente: 'Reglas automáticas de auditoría de la App de Citas (Firestore CRM) para la fecha consultada.',
                comoLeer: [
                    'Ráfaga: varios registros hechos con pocos segundos de diferencia. Doble Toque: el mismo cliente gestionado varias veces seguidas.',
                    'Adelantado: contacto hecho antes de la fecha que le correspondía. Repetitivo: comentarios o acciones idénticas en serie.',
                    'Si aparece alguna barra roja, dale clic (o al botón "Ver Alertas") para revisar los casos exactos.'
                ]
            }
        }
        // #endregion
    };

    const estadoModos = {};

    function obtenerConfigAyuda(clave, modo) {
        const entrada = CATALOGO_AYUDA_GRAFICAS[clave];
        if (!entrada) return null;
        if (modo && entrada[modo]) return entrada[modo];
        if (entrada.default) return entrada.default;
        const primeraClave = Object.keys(entrada)[0];
        return entrada[primeraClave] || null;
    }

    function construirHtmlAyuda(clave, modo, abierto = false) {
        const cfg = obtenerConfigAyuda(clave, modo);
        if (!cfg) return '';
        const esc = window.escapeHTML || (s => String(s ?? ''));
        const panelId = `chart-help-panel-${clave}`;

        const itemsLeer = (cfg.comoLeer || [])
            .map(txt => `<li>${esc(txt)}</li>`)
            .join('');

        return `
            <div class="chart-help-row">
                <p class="chart-help-sub">${esc(cfg.resumen)}</p>
                <button type="button"
                    class="chart-help-btn${abierto ? ' activo' : ''}"
                    data-chart-help-toggle="${esc(clave)}"
                    aria-expanded="${abierto ? 'true' : 'false'}"
                    aria-controls="${panelId}"
                    title="Ver origen de datos y cómo interpretar esta gráfica">
                    <span class="chart-help-q" aria-hidden="true">?</span>
                    <span>${abierto ? 'Ocultar guía' : 'Cómo leerla'}</span>
                </button>
            </div>
            <div id="${panelId}" class="chart-help-panel${abierto ? '' : ' oculto'}" role="region" aria-label="Guía de la gráfica">
                <div class="chart-help-grid">
                    <div class="chart-help-block">
                        <div class="chart-help-lbl">Qué muestra</div>
                        <p class="chart-help-txt">${esc(cfg.queMuestra)}</p>
                    </div>
                    <div class="chart-help-block">
                        <div class="chart-help-lbl">De dónde sale la información</div>
                        <p class="chart-help-txt">${esc(cfg.fuente)}</p>
                    </div>
                </div>
                <div class="chart-help-block chart-help-read">
                    <div class="chart-help-lbl">Cómo leerla rápido</div>
                    <ul class="chart-help-list">${itemsLeer}</ul>
                </div>
            </div>
        `;
    }

    function renderizarContenedorAyuda(el, clave, modo) {
        if (!el) return;
        const estabaAbierto = el.dataset.helpOpen === 'true';
        el.dataset.helpMode = modo || 'default';
        el.innerHTML = construirHtmlAyuda(clave, modo, estabaAbierto);
    }

    window.actualizarAyudaGrafica = function (clave, modo = 'default') {
        if (!clave || !CATALOGO_AYUDA_GRAFICAS[clave]) return;
        estadoModos[clave] = modo || 'default';
        document.querySelectorAll(`[data-chart-help="${clave}"]`).forEach(el => {
            renderizarContenedorAyuda(el, clave, estadoModos[clave]);
        });
    };

    window.inicializarAyudasGraficas = function () {
        document.querySelectorAll('[data-chart-help]').forEach(el => {
            const clave = el.dataset.chartHelp;
            if (!clave || !CATALOGO_AYUDA_GRAFICAS[clave]) return;
            const modoInicial = estadoModos[clave] || el.dataset.chartHelpMode || 'default';
            estadoModos[clave] = modoInicial;
            renderizarContenedorAyuda(el, clave, modoInicial);
        });
    };

    document.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-chart-help-toggle]');
        if (!btn) return;
        const clave = btn.dataset.chartHelpToggle;
        const contenedor = btn.closest('[data-chart-help]');
        if (!contenedor || !clave) return;

        const nuevoAbierto = contenedor.dataset.helpOpen !== 'true';
        contenedor.dataset.helpOpen = nuevoAbierto ? 'true' : 'false';
        const panel = contenedor.querySelector('.chart-help-panel');
        if (panel) panel.classList.toggle('oculto', !nuevoAbierto);
        btn.classList.toggle('activo', nuevoAbierto);
        btn.setAttribute('aria-expanded', nuevoAbierto ? 'true' : 'false');
        const spanTxt = btn.querySelector('span:last-child');
        if (spanTxt) spanTxt.textContent = nuevoAbierto ? 'Ocultar guía' : 'Cómo leerla';
    });

    document.addEventListener('DOMContentLoaded', () => {
        window.inicializarAyudasGraficas();
    });
})();
