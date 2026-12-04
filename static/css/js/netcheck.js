
// ==========================================
// NETCHECK - DIAGNOSTICO DESDE EL NAVEGADOR
// ==========================================

document.addEventListener("DOMContentLoaded", () => {

    const boton = document.getElementById("runDiagnostic");

    if (!boton) {
        console.error("No se encontró el botón de diagnóstico.");
        return;
    }

    const formulario = boton.closest("form");

    // Evitar que el formulario envíe los datos a Render
    if (formulario) {
        formulario.addEventListener("submit", (evento) => {
            evento.preventDefault();
            ejecutarDiagnostico();
        });
    } else {
        boton.addEventListener("click", ejecutarDiagnostico);
    }

    // Actualizar un elemento de la página
    function actualizar(id, valor) {
        const elemento = document.getElementById(id);

        if (elemento) {
            elemento.textContent = valor;
        }
    }

    // Realizar una solicitud para comprobar conectividad
    async function probarConexion() {

        const controlador = new AbortController();

        const temporizador = setTimeout(() => {
            controlador.abort();
        }, 7000);

        const inicio = performance.now();

        try {
            await fetch(
                "https://www.gstatic.com/generate_204?netcheck=" +
                Date.now() + Math.random(),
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

    // Ejecutar el diagnóstico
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
            "Se están realizando pruebas desde este dispositivo."
        );

        const pruebas = [];

        // Realizar cinco pruebas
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

        const perdida = Math.round(
            (fallidas / pruebas.length) * 100
        );

        let latencia = null;

        if (exitosas.length > 0) {

            const suma = exitosas.reduce(
                (total, prueba) => total + prueba.tiempo,
                0
            );

            latencia = Math.round(suma / exitosas.length);
        }

        // Mostrar resultados
        actualizar("ip-address", "No disponible");
        actualizar("gateway-address", "No disponible");

        actualizar(
            "internet-status",
            exitosas.length > 0 ? "Conectado" : "Sin respuesta"
        );

        actualizar(
            "latency-value",
            latencia !== null ? `${latencia} ms` : "No disponible"
        );

        actualizar("gateway-result", "No disponible");

        actualizar(
            "internet-result",
            exitosas.length > 0 ? "Conectado" : "Sin respuesta"
        );

        actualizar("packet-loss", `${perdida} %`);

        // Diagnóstico general
        if (!navigator.onLine) {

            actualizar("general-status", "Dispositivo sin conexión");

            actualizar(
                "general-message",
                "El navegador informa que el dispositivo no tiene conexión de red."
            );

        } else if (exitosas.length === 0) {

            actualizar("general-status", "Sin respuesta externa");

            actualizar(
                "general-message",
                "No se pudo completar ninguna prueba. Comprueba tu conexión e inténtalo nuevamente."
            );

        } else if (perdida > 0) {

            actualizar("general-status", "Conexión con fallos");

            actualizar(
                "general-message",
                `Se detectó un ${perdida}% de solicitudes fallidas durante las pruebas.`
            );

        } else {

            actualizar("general-status", "Conexión estable");

            actualizar(
                "general-message",
                "Las cinco pruebas finalizaron correctamente. El dispositivo tiene conectividad externa."
            );
        }

        boton.disabled = false;
        boton.textContent = "▶ Ejecutar diagnóstico";
    }

});
