
document.addEventListener("DOMContentLoaded", () => {

    const boton = document.getElementById("runDiagnostic");
    const formulario = document.getElementById("diagnosticForm");

    if (!boton || !formulario) {
        console.error("NETCHECK: No se encontró el botón o formulario.");
        return;
    }

    // Evitar que el formulario envíe los datos a Render.
    formulario.addEventListener("submit", (evento) => {
        evento.preventDefault();
        ejecutarDiagnostico();
    });

    // Actualizar los resultados de la página.
    function actualizar(id, valor) {
        const elemento = document.getElementById(id);

        if (elemento) {
            elemento.textContent = valor;
        } else {
            console.warn("NETCHECK: No se encontró el elemento:", id);
        }
    }

    // Comprobar conectividad con un servicio externo.
    async function probarConexion() {

        const controlador = new AbortController();
        const inicio = performance.now();

        const temporizador = setTimeout(() => {
            controlador.abort();
        }, 7000);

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

    // Ejecutar el diagnóstico.
    async function ejecutarDiagnostico() {

        boton.disabled = true;
        boton.textContent = "Analizando conexión...";

        actualizar("ip-address", "No disponible");
        actualizar("gateway-address", "No disponible");
        actualizar("internet-status", "Comprobando...");
        actualizar("latency-value", "Calculando...");
        actualizar("gateway-result", "No disponible");
        actualizar("internet-result", "Comprobando...");
        actualizar("packet-loss", "Calculando...");
        actualizar("general-status", "Diagnóstico en proceso");
        actualizar(
            "general-message",
            "Se están realizando cinco pruebas de conectividad web."
        );

        try {

            const pruebas = [];

            // Ejecutar cinco pruebas de conexión.
            for (let i = 0; i < 5; i++) {

                const resultado = await probarConexion();

                pruebas.push(resultado);

                boton.textContent =
                    `Analizando conexión... ${i + 1}/5`;
            }

            const exitosas = pruebas.filter(
                prueba => prueba.conectado
            );

            const fallidas = pruebas.length - exitosas.length;

            const porcentajeFallido = Math.round(
                (fallidas / pruebas.length) * 100
            );

            let tiempoPromedio = null;

            if (exitosas.length > 0) {

                const suma = exitosas.reduce(
                    (total, prueba) => total + prueba.tiempo,
                    0
                );

                tiempoPromedio = Math.round(
                    suma / exitosas.length
                );
            }

            // Mostrar información disponible.
            actualizar("ip-address", "No disponible en navegador");
            actualizar("gateway-address", "No disponible en navegador");

            actualizar(
                "internet-status",
                exitosas.length > 0 ? "Conectividad externa" : "Sin respuesta"
            );

            actualizar(
                "latency-value",
                tiempoPromedio !== null
                    ? `${tiempoPromedio} ms`
                    : "No disponible"
            );

            actualizar(
                "gateway-result",
                "No comprobable desde navegador"
            );

            actualizar(
                "internet-result",
                exitosas.length > 0
                    ? "Con respuesta"
                    : "Sin respuesta"
            );

            actualizar(
                "packet-loss",
                `${fallidas} de 5 (${porcentajeFallido}%)`
            );

            // Diagnóstico general.
            if (!navigator.onLine) {

                actualizar(
                    "general-status",
                    "Dispositivo sin conexión"
                );

                actualizar(
                    "general-message",
                    "El navegador informa que el dispositivo no tiene conexión de red."
                );

            } else if (exitosas.length === 0) {

                actualizar(
                    "general-status",
                    "Sin respuesta externa"
                );

                actualizar(
                    "general-message",
                    "No se pudieron completar las solicitudes web. Comprueba tu conexión e inténtalo nuevamente."
                );

            } else if (fallidas > 0) {

                actualizar(
                    "general-status",
                    "Conectividad con fallos"
                );

                actualizar(
                    "general-message",
                    `Se completaron ${exitosas.length} de 5 solicitudes web.`
                );

            } else {

                actualizar(
                    "general-status",
                    "Conectividad externa disponible"
                );

                actualizar(
                    "general-message",
                    "Las cinco solicitudes web finalizaron correctamente. La conexión externa respondió."
                );
            }

        } catch (error) {

            console.error("Error durante el diagnóstico:", error);

            actualizar(
                "general-status",
                "Error en el diagnóstico"
            );

            actualizar(
                "general-message",
                "Ocurrió un problema al realizar las pruebas. Inténtalo nuevamente."
            );

        } finally {

            boton.disabled = false;
            boton.textContent = "▶ Ejecutar diagnóstico";

        }
    }

    console.log("NETCHECK: Diagnóstico del navegador cargado correctamente.");

});
