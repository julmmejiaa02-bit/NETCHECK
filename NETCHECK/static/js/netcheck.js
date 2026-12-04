document.addEventListener("DOMContentLoaded", () => {
    const boton = document.getElementById("runDiagnostic");
    const formulario = document.getElementById("diagnosticForm");

    if (!boton || !formulario) {
        console.error("NETCHECK: No se encontró el formulario o botón.");
        return;
    }

    formulario.addEventListener("submit", async (evento) => {
        evento.preventDefault();

        boton.disabled = true;
        boton.textContent = "Analizando red...";

        actualizar("ip-address", "Consultando...");
        actualizar("gateway-address", "Consultando...");
        actualizar("internet-status", "Comprobando...");
        actualizar("latency-value", "Midiendo...");
        actualizar("gateway-result", "En proceso...");
        actualizar("internet-result", "En proceso...");
        actualizar("packet-loss", "Calculando...");
        actualizar("general-status", "Diagnóstico en proceso");
        actualizar("general-message", "Comprobando la conexión externa mediante HTTPS...");

        try {
            const respuesta = await fetch(
                "http://127.0.0.1:8765/diagnostico",
                { method: "GET", cache: "no-store" }
            );

            const datos = await respuesta.json();

            if (!respuesta.ok) {
                throw new Error(datos.error || `Error HTTP ${respuesta.status}`);
            }

            const latenciaHttps = datos.internet_latency;
            const perdidaPing = datos.internet_loss;

            actualizar("ip-address", datos.ip || "No disponible");
            actualizar("gateway-address", datos.gateway || "No disponible");
            actualizar(
                "internet-status",
                datos.internet_ok ? "Conectada" : "Sin conexión"
            );
            actualizar(
                "latency-value",
                latenciaHttps !== null && latenciaHttps !== undefined
                    ? `${latenciaHttps} ms`
                    : "No disponible"
            );
            actualizar(
                "gateway-result",
                datos.gateway_ok ? "Gateway conectado" : "Gateway sin respuesta"
            );

            let detalleExterno = datos.internet_ok
                ? "Acceso HTTPS verificado"
                : "No se pudo establecer conexión HTTPS";

            if (datos.internet_ping_ok) {
                detalleExterno += " | Ping externo correcto";
            } else {
                detalleExterno += " | Ping ICMP sin respuesta";
            }

            actualizar("internet-result", detalleExterno);
            actualizar(
                "packet-loss",
                perdidaPing !== null && perdidaPing !== undefined
                    ? `${perdidaPing} % (ping ICMP)`
                    : "No disponible"
            );

            let estado;
            let mensaje;

            if (!datos.gateway_ok) {
                estado = datos.internet_ok
                    ? "Internet disponible; gateway sin respuesta al ping"
                    : "Problemas de conectividad";
                mensaje = datos.internet_ok
                    ? "La prueba HTTPS confirma acceso a Internet, aunque el gateway no respondió al ping."
                    : "No hubo respuesta del gateway ni se pudo verificar acceso HTTPS.";
            } else if (datos.internet_ok) {
                estado = "Conexión a Internet activa";
                mensaje = `Acceso HTTPS verificado. Tiempo de respuesta: ${latenciaHttps} ms.`;
                if (!datos.internet_ping_ok) {
                    mensaje += " La red no respondió al ping ICMP externo; esto no impide confirmar Internet por HTTPS.";
                }
            } else {
                estado = "Sin acceso externo verificado";
                mensaje = datos.internet_error || "El gateway responde, pero falló la comprobación HTTPS.";
            }

            actualizar("general-status", estado);
            actualizar("general-message", mensaje);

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
                `No se pudo conectar con el agente local: ${error.message}`
            );
        } finally {
            boton.disabled = false;
            boton.textContent = "▶ Ejecutar diagnóstico";
        }
    });

    function actualizar(id, valor) {
        const elemento = document.getElementById(id);
        if (elemento) elemento.textContent = valor;
    }

    console.log("NETCHECK: Diagnóstico HTTPS y medición de latencia cargados.");
});
