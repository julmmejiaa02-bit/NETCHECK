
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

        actualizar("internet-status", "Comprobando...");
        actualizar("latency-value", "Calculando...");
        actualizar("general-status", "Diagnóstico en proceso");
        actualizar("general-message", "Consultando el agente local...");

        try {
            const respuesta = await fetch(
                "http://127.0.0.1:8765/diagnostico",
                {
                    method: "GET",
                    cache: "no-store"
                }
            );

            if (!respuesta.ok) {
                throw new Error("El agente respondió con un error.");
            }

            const datos = await respuesta.json();

            // Obtener latencia y pérdida desde el resultado del ping.
            const ping = datos.ping || "";
            const promedio = ping.match(/Media\s*=\s*(\d+)\s*ms/i);
            const perdidos = ping.match(/(\d+)%\s*perdidos/i);

            const latencia = promedio ? `${promedio[1]} ms` : "No disponible";
            const perdida = perdidos ? `${perdidos[1]} %` : "No disponible";

            actualizar("ip-address", datos.ip || "No disponible");
            actualizar("gateway-address", datos.gateway || "No disponible");
            actualizar("internet-status", "Agente conectado");
            actualizar("latency-value", latencia);
            actualizar("gateway-result", "Gateway identificado");
            actualizar("internet-result", "Ping realizado");
            actualizar("packet-loss", perdida);
            actualizar("general-status", "Diagnóstico completado");
            actualizar(
                "general-message",
                "Se obtuvo la información de red y se ejecutó la prueba de ping desde este equipo."
            );

        } catch (error) {
            console.error("NETCHECK:", error);

            actualizar("internet-status", "Agente no disponible");
            actualizar("latency-value", "No disponible");
            actualizar("gateway-result", "Sin respuesta");
            actualizar("internet-result", "No comprobado");
            actualizar("packet-loss", "No disponible");
            actualizar("general-status", "No se pudo completar");
            actualizar(
                "general-message",
                "No se pudo conectar con el agente local. Comprueba que esté ejecutándose."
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

    console.log("NETCHECK: Sistema conectado al agente local.");
});
