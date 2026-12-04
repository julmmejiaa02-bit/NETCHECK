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
        mostrarCargando();

        try {
            // El diagnóstico se realiza exclusivamente con el agente de esta computadora.
            // El tiempo de espera es amplio porque se ejecutan varias pruebas de red.
            const controlador = new AbortController();
            const temporizador = setTimeout(() => controlador.abort(), 45000);

            let respuesta;
            try {
                respuesta = await fetch("http://127.0.0.1:8765/diagnostico", {
                    method: "GET",
                    mode: "cors",
                    cache: "no-store",
                    credentials: "omit",
                    signal: controlador.signal
                });
            } finally {
                clearTimeout(temporizador);
            }

            if (!respuesta.ok) {
                throw new Error(`El agente respondió con HTTP ${respuesta.status}.`);
            }

            const datos = await respuesta.json();

            if (!datos.ip || !("internet_ok" in datos)) {
                throw new Error("El agente local no devolvió el diagnóstico completo. Reiniciá local_agent.py y volvé a intentar.");
            }

            mostrarDiagnostico(datos);

        } catch (error) {
            console.error("NETCHECK:", error);

            actualizar("ip-label", "Dirección IP local");
            actualizar("ip-description", "IP del dispositivo");
            actualizar("ip-address", "Agente no disponible");
            actualizar("gateway-address", "No comprobado");
            actualizar("internet-status", "No comprobado");
            actualizar("latency-value", "No disponible");
            actualizar("gateway-result", "No comprobado");
            actualizar("internet-result", "No comprobado");
            actualizar("packet-loss", "No disponible");
            actualizar("general-status", "No se pudo completar");

            const mensaje = error.name === "AbortError"
                ? "El diagnóstico tardó demasiado. Comprobá que local_agent.py esté ejecutándose y volvé a intentarlo."
                : "No se pudo conectar con el agente local. Abrí local_agent.py en esta computadora y permití el acceso a la red local cuando el navegador lo solicite.";

            actualizar("general-message", mensaje);

        } finally {
            boton.disabled = false;
            boton.textContent = "▶ Ejecutar diagnóstico";
        }
    });

    function mostrarDiagnostico(datos) {
        actualizar("ip-label", "Dirección IP local");
        actualizar("ip-description", "IP del dispositivo");
        actualizar("ip-address", datos.ip || "No disponible");
        actualizar("gateway-address", datos.gateway || "No disponible");

        actualizar(
            "internet-status",
            datos.internet_ok ? "Conectada" : "Sin conexión"
        );

        actualizar(
            "latency-value",
            datos.internet_latency != null
                ? `${datos.internet_latency} ms`
                : "Sin respuesta"
        );

        actualizar(
            "gateway-result",
            datos.gateway_ok
                ? `Conectado · ${formatoMs(datos.gateway_latency)}`
                : "Sin respuesta"
        );

        let resultadoInternet = datos.internet_ok
            ? "HTTPS conectado"
            : "HTTPS sin conexión";

        resultadoInternet += datos.internet_ping_ok
            ? ` · Ping: ${formatoMs(datos.internet_ping_latency)}`
            : " · Ping sin respuesta";

        actualizar("internet-result", resultadoInternet);

        actualizar(
            "packet-loss",
            datos.internet_loss != null
                ? `${datos.internet_loss} %`
                : "No disponible"
        );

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
                "El gateway respondió, pero la prueba HTTPS no pudo comunicarse con servidores externos."
            );
        } else if ((datos.internet_loss || 0) > 0) {
            actualizar("general-status", "Con pérdida de paquetes");
            actualizar(
                "general-message",
                `Internet está disponible mediante HTTPS, pero se detectó ${datos.internet_loss}% de pérdida de paquetes en el ping externo.`
            );
        } else if (datos.internet_latency != null && datos.internet_latency > 150) {
            actualizar("general-status", "Conexión con latencia elevada");
            actualizar(
                "general-message",
                `La conexión está disponible, pero la latencia HTTPS fue de ${datos.internet_latency} ms.`
            );
        } else {
            actualizar("general-status", "Conexión estable");
            actualizar(
                "general-message",
                "Las pruebas de gateway, HTTPS y ping externo finalizaron correctamente, sin pérdida de paquetes."
            );
        }

        console.log("NETCHECK: Diagnóstico de computadora completado", datos);
    }

    function mostrarCargando() {
        actualizar("ip-label", "Dirección IP local");
        actualizar("ip-description", "IP del dispositivo");
        actualizar("ip-address", "Consultando...");
        actualizar("gateway-address", "Consultando...");
        actualizar("internet-status", "Comprobando...");
        actualizar("latency-value", "Calculando...");
        actualizar("gateway-result", "En prueba...");
        actualizar("internet-result", "En prueba...");
        actualizar("packet-loss", "Calculando...");
        actualizar("general-status", "Diagnóstico en proceso");
        actualizar(
            "general-message",
            "Ejecutando las pruebas desde el agente local de esta computadora..."
        );
    }

    function actualizar(id, valor) {
        const elemento = document.getElementById(id);
        if (elemento) elemento.textContent = valor;
    }

    function formatoMs(valor) {
        return valor == null ? "latencia no disponible" : `${valor} ms`;
    }

    console.log("NETCHECK: Modo exclusivo para computadora cargado.");
});
