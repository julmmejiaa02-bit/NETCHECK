
document.addEventListener("DOMContentLoaded", () => {

    const boton = document.getElementById("runDiagnostic");
    const formulario = document.getElementById("diagnosticForm");

    if (!boton || !formulario) {
        console.error("NETCHECK: No se encontró el botón o formulario.");
        return;
    }

    const AGENT_URL = "http://127.0.0.1:8765/diagnostico";

    formulario.addEventListener("submit", (evento) => {
        evento.preventDefault();
        ejecutarDiagnostico();
    });

    function actualizar(id, valor) {
        const elemento = document.getElementById(id);
        if (elemento) {
            elemento.textContent = valor;
        } else {
            console.warn("NETCHECK: No se encontró el elemento:", id);
        }
    }

    // Consultar el agente local de Python.
    async function obtenerDiagnosticoLocal() {

        const controlador = new AbortController();
        const temporizador = setTimeout(() => controlador.abort(), 10000);

        try {
            const respuesta = await fetch(AGENT_URL, {
                method: "GET",
                signal: controlador.signal,
                cache: "no-store"
            });

            if (!respuesta.ok) {
                throw new Error("El agente local respondió con error.");
            }

            return await respuesta.json();

        } finally {
            clearTimeout(temporizador);
        }
    }

    // Extraer pérdida y latencia del resultado de ping de Windows.
    function analizarPing(salida) {

        const enviados = salida.match(
            /(?:enviados|sent)\s*=\s*(\d+)/i
        );

        const recibidos = salida.match(
            /(?:recibidos|received)\s*=\s*(\d+)/i
        );

        const perdidos = salida.match(
            /(?:perdidos|lost)\s*=\s*(\d+)/i
        );

        const media = salida.match(
            /(?:Media|Average)\s*=\s*(\d+)\s*ms/i
        );

        const total = enviados ? Number(enviados[1]) : 5;
        const fallidos = perdidos
            ? Number(perdidos[1])
            : recibidos
                ? total - Number(recibidos[1])
                : null;

        return {
            enviados: total,
            perdidos: fallidos,
            porcentaje: fallidos !== null && total > 0
                ? Math.round((fallidos / total) * 100)
                : null,
            latencia: media ? Number(media[1]) : null,
            correcto: recibidos ? Number(recibidos[1]) > 0 : false
        };
    }

    // Comprobar conectividad web como respaldo.
    async function probarConexionWeb() {

        const controlador = new AbortController();
        const temporizador = setTimeout(
            () => controlador.abort(),
            7000
        );

        const inicio = performance.now();

        try {
            await fetch(
                "https://www.gstatic.com/generate_204?netcheck=" + Date.now(),
                {
                    method: "GET",
                    mode: "no-cors",
                    cache: "no-store",
                    signal: controlador.signal
                }
            );

            return {
                conectado: true,
                tiempo: Math.round(performance.now() - inicio)
            };

        } catch (error) {
            return {
                conectado: false,
                tiempo: null
            };

        } finally {
            clearTimeout(temporizador);
        }
    }

    async function ejecutarDiagnostico() {

        boton.disabled = true;
        boton.textContent = "Analizando conexión...";

        actualizar("ip-address", "Consultando...");
        actualizar("gateway-address", "Consultando...");
        actualizar("internet-status", "Comprobando...");
        actualizar("latency-value", "Calculando...");
        actualizar("gateway-result", "Comprobando...");
        actualizar("internet-result", "Comprobando...");
        actualizar("packet-loss", "Calculando...");
        actualizar("general-status", "Diagnóstico en proceso");
        actualizar(
            "general-message",
            "Consultando el agente local y comprobando la conexión externa."
        );

        try {

            let datosLocales = null;
            let ping = null;

            // Intentar obtener IP, gateway y ping reales.
            try {
                datosLocales = await obtenerDiagnosticoLocal();
                ping = analizarPing(datosLocales.ping);

                actualizar("ip-address", datosLocales.ip);
                actualizar("gateway-address", datosLocales.gateway);

                actualizar(
                    "gateway-result",
                    ping.correcto ? "Conectado" : "Sin respuesta"
                );

                actualizar(
                    "packet-loss",
                    ping.porcentaje !== null
                        ? `${ping.perdidos} de ${ping.enviados} (${ping.porcentaje}%)`
                        : "No disponible"
                );

                actualizar(
                    "latency-value",
                    ping.latencia !== null
                        ? `${ping.latencia} ms`
                        : "Sin respuesta"
                );

            } catch (error) {

                console.warn("Agente local no disponible:", error);

                actualizar("ip-address", "Agente no disponible");
                actualizar("gateway-address", "Agente no disponible");
                actualizar("gateway-result", "No disponible");
                actualizar("packet-loss", "No disponible");
            }

            // Comprobar conexión externa desde el navegador.
            const pruebas = [];

            for (let i = 0; i < 5; i++) {
                pruebas.push(await probarConexionWeb());
                boton.textContent = `Comprobando Internet... ${i + 1}/5`;
            }

            const exitosas = pruebas.filter(p => p.conectado);
            const fallidas = pruebas.length - exitosas.length;

            actualizar(
                "internet-status",
                exitosas.length > 0 ? "Conectividad externa" : "Sin respuesta"
            );

            actualizar(
                "internet-result",
                exitosas.length > 0 ? "Con respuesta" : "Sin respuesta"
            );

            // Si el agente no respondió, mostrar latencia web.
            if (!datosLocales) {
                const tiempos = exitosas.map(p => p.tiempo);

                const promedio = tiempos.length
                    ? Math.round(
                        tiempos.reduce((a, b) => a + b, 0) / tiempos.length
                    )
                    : null;

                actualizar(
                    "latency-value",
                    promedio !== null ? `${promedio} ms (web)` : "No disponible"
                );
            }

            // Diagnóstico general.
            if (datosLocales && ping && ping.correcto && exitosas.length > 0) {

                actualizar("general-status", "Conexión estable");

                actualizar(
                    "general-message",
                    `IP: ${datosLocales.ip}. Gateway: ${datosLocales.gateway}. ` +
                    `Ping promedio: ${ping.latencia ?? "No disponible"} ms. ` +
                    `Pérdida hacia el gateway: ${ping.porcentaje ?? "No disponible"}%. ` +
                    "También se comprobó la conectividad externa."
                );

            } else if (!datosLocales && exitosas.length > 0) {

                actualizar("general-status", "Conectividad externa disponible");

                actualizar(
                    "general-message",
                    "Internet responde, pero no se pudo conectar con el agente local. " +
                    "Ejecuta local_agent.py para consultar la IP y el gateway."
                );

            } else if (datosLocales && !ping.correcto) {

                actualizar("general-status", "Problema de conectividad");

                actualizar(
                    "general-message",
                    "El agente local respondió, pero no hubo respuesta del gateway o de Internet."
                );

            } else {

                actualizar("general-status", "Sin conexión externa");

                actualizar(
                    "general-message",
                    `No se completaron las pruebas web. Solicitudes fallidas: ${fallidas} de 5.`
                );
            }

        } catch (error) {

            console.error("NETCHECK:", error);

            actualizar("general-status", "Error en el diagnóstico");

            actualizar(
                "general-message",
                "Ocurrió un problema al realizar las pruebas."
            );

        } finally {

            boton.disabled = false;
            boton.textContent = "▶ Ejecutar diagnóstico";
        }
    }

    console.log("NETCHECK: Diagnóstico cargado correctamente.");
});
