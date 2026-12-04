
document.addEventListener("DOMContentLoaded", () => {
    const formulario = document.getElementById("diagnosticForm");
    const boton = document.getElementById("runDiagnostic");

    if (!formulario || !boton) {
        console.error("NETCHECK: No se encontró el formulario o el botón.");
        return;
    }

    formulario.addEventListener("submit", async (evento) => {
        evento.preventDefault();

        boton.disabled = true;
        boton.textContent = "Analizando red...";

        actualizar("ip-address", "Consultando...");
        actualizar("gateway-address", "Consultando...");
        actualizar("internet-status", "Comprobando...");
        actualizar("latency-value", "Calculando...");
        actualizar("gateway-result", "En prueba...");
        actualizar("internet-result", "En prueba...");
        actualizar("packet-loss", "Calculando...");
        actualizar("general-status", "Diagnóstico en proceso");
        actualizar("general-message", "Consultando el agente local de este equipo...");

        try {
            const respuesta = await fetch(
                "http://127.0.0.1:8765/diagnostico",
                {
                    method: "GET",
                    mode: "cors",
                    cache: "no-store",
                    credentials: "omit"
                }
            );

            if (!respuesta.ok) {
                throw new Error(`El agente respondió con HTTP ${respuesta.status}.`);
            }

            const datos = await respuesta.json();

            // Datos de red
            actualizar("ip-address", datos.ip || "No disponible");
            actualizar("gateway-address", datos.gateway || "No disponible");

            // Conexión real a Internet mediante HTTPS
            actualizar(
                "internet-status",
                datos.internet_ok ? "Conectada" : "Sin conexión"
            );

            // Latencia medida mediante HTTPS
            actualizar(
                "latency-value",
                datos.internet_latency !== null &&
                datos.internet_latency !== undefined
                    ? `${datos.internet_latency} ms`
                    : "Sin respuesta"
            );

            // Estado del gateway
            actualizar(
                "gateway-result",
                datos.gateway_ok
                    ? `Conectado · ${formatoMs(datos.gateway_latency)}`
                    : "Sin respuesta"
            );

            // Ping externo independiente de HTTPS
            let resultadoInternet = datos.internet_ok
                ? "HTTPS conectado"
                : "HTTPS sin conexión";

            if (datos.internet_ping_ok) {
                resultadoInternet +=
                    ` · Ping: ${formatoMs(datos.internet_ping_latency)}`;
            } else {
                resultadoInternet += " · Ping sin respuesta";
            }

            actualizar("internet-result", resultadoInternet);

            // Pérdida de paquetes ICMP
            actualizar(
                "packet-loss",
                datos.internet_loss !== null &&
                datos.internet_loss !== undefined
                    ? `${datos.internet_loss} %`
                    : "No disponible"
            );

            // Diagnóstico general
            if (!datos.gateway_ok) {
                actualizar("general-status", "Problemas en la red local");
                actualizar(
                    "general-message",
                    "La puerta de enlace no respondió correctamente. Revisá la conexión con el router."
                );

            } else if (!datos.internet_ok) {
                actualizar("general-status", "Sin conexión a Internet");
                actualizar(
                    "general-message",
                    "El gateway respondió, pero la prueba de conexión HTTPS no pudo comunicarse con los servidores externos."
                );

            } else if ((datos.internet_loss || 0) > 0) {
                actualizar("general-status", "Con pérdida de paquetes");
                actualizar(
                    "general-message",
                    `Internet está disponible mediante HTTPS, pero se detectó ${datos.internet_loss}% de pérdida de paquetes en el ping externo.`
                );

            } else {
                actualizar("general-status", "Conexión estable");
                actualizar(
                    "general-message",
                    "La conexión HTTPS y las pruebas de conectividad finalizaron correctamente, sin pérdida de paquetes."
                );
            }

            // Mostrar información adicional en consola
            console.log("NETCHECK: Diagnóstico completado", datos);

        } catch (error) {
            console.error("NETCHECK:", error);

            actualizar("internet-status", "Agente no disponible");
            actualizar("latency-value", "No disponible");
            actualizar("gateway-result", "No comprobado");
            actualizar("internet-result", "No comprobado");
            actualizar("packet-loss", "No disponible");
            actualizar("general-status", "No se pudo completar");

            actualizar(
                "general-message",
                "El navegador no pudo comunicarse con el agente local. Verificá que esté ejecutándose y revisá los permisos de acceso a la red local."
            );

        } finally {
            boton.disabled = false;
            boton.textContent = "▶ Ejecutar diagnóstico";
        }
    });

    function actualizar(id, valor) {
        const elemento = document.getElementById(id);
        if (elemento) {
            elemento.textContent = valor;
        }
    }

    function formatoMs(valor) {
        return valor === null || valor === undefined
            ? "latencia no disponible"
            : `${valor} ms`;
    }

    console.log("NETCHECK: JavaScript cargado correctamente.");
});
