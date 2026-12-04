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
            // Primero intenta el diagnóstico completo en la computadora.
            const datosLocales = await consultarAgenteLocal();
            mostrarDiagnosticoCompleto(datosLocales);
        } catch (errorLocal) {
            console.info("NETCHECK: Agente local no disponible; usando modo navegador.", errorLocal);
            try {
                // En teléfonos, el navegador no puede consultar el gateway ni ejecutar ping ICMP.
                // Se mide el tiempo de ida y vuelta hasta el servidor público de NETCHECK.
                const datosMoviles = await consultarServidorNETCHECK();
                mostrarDiagnosticoMovil(datosMoviles);
            } catch (errorMovil) {
                console.error("NETCHECK:", errorMovil);
                actualizar("internet-status", "Sin respuesta");
                actualizar("latency-value", "No disponible");
                actualizar("gateway-result", "No disponible en navegador");
                actualizar("internet-result", "Servidor no alcanzable");
                actualizar("packet-loss", "No medible desde navegador");
                actualizar("general-status", "No se pudo completar");
                actualizar("general-message", "No fue posible comunicarse con NETCHECK. Revisá tu conexión e intentá nuevamente.");
            }
        } finally {
            boton.disabled = false;
            boton.textContent = "▶ Ejecutar diagnóstico";
        }
    });

    async function consultarAgenteLocal() {
        const controlador = new AbortController();
        const temporizador = setTimeout(() => controlador.abort(), 3500);
        try {
            const respuesta = await fetch("http://127.0.0.1:8765/diagnostico", {
                method: "GET",
                mode: "cors",
                cache: "no-store",
                credentials: "omit",
                signal: controlador.signal
            });
            if (!respuesta.ok) throw new Error(`El agente respondió con HTTP ${respuesta.status}.`);
            const datos = await respuesta.json();
            if (!datos.ip || !("internet_ok" in datos)) {
                throw new Error("El agente local no devolvió el formato de diagnóstico esperado.");
            }
            return datos;
        } finally {
            clearTimeout(temporizador);
        }
    }

    async function consultarServidorNETCHECK() {
        const inicio = performance.now();
        const respuesta = await fetch("/api/mobile-diagnostico?nocache=" + Date.now(), {
            method: "GET",
            cache: "no-store",
            credentials: "same-origin"
        });
        const latencia = Math.round(performance.now() - inicio);
        if (!respuesta.ok) throw new Error(`NETCHECK respondió con HTTP ${respuesta.status}.`);
        const datos = await respuesta.json();
        if (!datos.ok) throw new Error("El servidor no confirmó la prueba.");
        return { ...datos, latencia };
    }

    function mostrarDiagnosticoCompleto(datos) {
        actualizar("ip-label", "Dirección IP local");
        actualizar("ip-description", "IP del dispositivo");
        actualizar("ip-address", datos.ip || "No disponible");
        actualizar("gateway-address", datos.gateway || "No disponible");
        actualizar("internet-status", datos.internet_ok ? "Conectada" : "Sin conexión");
        actualizar("latency-value", datos.internet_latency != null ? `${datos.internet_latency} ms` : "Sin respuesta");
        actualizar("gateway-result", datos.gateway_ok ? `Conectado · ${formatoMs(datos.gateway_latency)}` : "Sin respuesta");

        let resultadoInternet = datos.internet_ok ? "HTTPS conectado" : "HTTPS sin conexión";
        resultadoInternet += datos.internet_ping_ok
            ? ` · Ping: ${formatoMs(datos.internet_ping_latency)}`
            : " · Ping sin respuesta";
        actualizar("internet-result", resultadoInternet);
        actualizar("packet-loss", datos.internet_loss != null ? `${datos.internet_loss} %` : "No disponible");

        if (!datos.gateway_ok) {
            actualizar("general-status", "Problemas en la red local");
            actualizar("general-message", "La puerta de enlace no respondió correctamente. Revisá la conexión con el router.");
        } else if (!datos.internet_ok) {
            actualizar("general-status", "Sin conexión a Internet");
            actualizar("general-message", "El gateway respondió, pero la prueba HTTPS no pudo comunicarse con servidores externos.");
        } else if ((datos.internet_loss || 0) > 0) {
            actualizar("general-status", "Con pérdida de paquetes");
            actualizar("general-message", `Internet está disponible, pero se detectó ${datos.internet_loss}% de pérdida de paquetes en el ping externo.`);
        } else {
            actualizar("general-status", "Conexión estable");
            actualizar("general-message", "La conexión HTTPS y las pruebas de conectividad finalizaron correctamente, sin pérdida de paquetes.");
        }
        console.log("NETCHECK: Diagnóstico completo", datos);
    }

    function mostrarDiagnosticoMovil(datos) {
        actualizar("ip-address", datos.ip_publica || "No disponible");
        actualizar("gateway-address", "No disponible en navegador");
        actualizar("ip-label", "Dirección IP pública");
        actualizar("ip-description", "IP pública detectada por NETCHECK");
        actualizar("internet-status", "Conectada");
        actualizar("latency-value", `${datos.latencia} ms`);
        actualizar("gateway-result", "No medible desde navegador móvil");
        actualizar("internet-result", "Servidor NETCHECK alcanzable");
        actualizar("packet-loss", "No medible desde navegador");
        actualizar("general-status", "Conexión disponible");
        actualizar("general-message", `El teléfono pudo comunicarse con el servidor NETCHECK. Tiempo de respuesta navegador-servidor: ${datos.latencia} ms. El navegador móvil no permite consultar directamente el gateway ni ejecutar ping ICMP.`);
        console.log("NETCHECK: Diagnóstico móvil", datos);
    }

    function mostrarCargando() {
        actualizar("ip-address", "Consultando...");
        actualizar("gateway-address", "Consultando...");
        actualizar("internet-status", "Comprobando...");
        actualizar("latency-value", "Calculando...");
        actualizar("gateway-result", "En prueba...");
        actualizar("internet-result", "En prueba...");
        actualizar("packet-loss", "Calculando...");
        actualizar("general-status", "Diagnóstico en proceso");
        actualizar("general-message", "Comprobando el agente local o el servidor NETCHECK...");
    }

    function actualizar(id, valor) {
        const elemento = document.getElementById(id);
        if (elemento) elemento.textContent = valor;
    }

    function formatoMs(valor) {
        return valor == null ? "latencia no disponible" : `${valor} ms`;
    }

    console.log("NETCHECK: JavaScript cargado correctamente.");
});
