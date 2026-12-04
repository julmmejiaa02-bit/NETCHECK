
from flask import Flask, render_template, jsonify, request
import subprocess
import socket
import re
import platform

app = Flask(__name__)


# ==========================================
# CONFIGURACION DEL SISTEMA
# ==========================================

HOST = "127.0.0.1"
PORT = 5000
DESTINO_INTERNET = "1.1.1.1"


# ==========================================
# 1. OBTENER DIRECCION IP LOCAL
# ==========================================

def obtener_ip():

    conexion = None

    try:
        conexion = socket.socket(
            socket.AF_INET,
            socket.SOCK_DGRAM
        )

        conexion.settimeout(3)
        conexion.connect((DESTINO_INTERNET, 80))

        return conexion.getsockname()[0]

    except OSError:
        return "No disponible"

    finally:
        if conexion:
            conexion.close()


# ==========================================
# 2. OBTENER PUERTA DE ENLACE
# ==========================================

def obtener_gateway():

    if platform.system().lower() == "windows":

        comando = [
            "powershell",
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "Get-NetRoute -AddressFamily IPv4 "
            "-DestinationPrefix '0.0.0.0/0' "
            "| Sort-Object RouteMetric,InterfaceMetric "
            "| Select-Object -First 1 "
            "-ExpandProperty NextHop"
        ]

        try:
            resultado = subprocess.run(
                comando,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=10
            )

            gateway = resultado.stdout.strip()

            if resultado.returncode == 0 and gateway:

                partes = gateway.split(".")

                if (
                    len(partes) == 4
                    and all(
                        parte.isdigit() and 0 <= int(parte) <= 255
                        for parte in partes
                    )
                ):
                    return gateway

        except (OSError, subprocess.SubprocessError):
            pass

    return "No disponible"


# ==========================================
# 3. EJECUTAR PRUEBA DE CONECTIVIDAD PING
# ==========================================

def probar_ping(destino):

    sistema = platform.system().lower()

    if sistema == "windows":

        comando = [
            "ping",
            "-n", "4",
            "-w", "2000",
            destino
        ]

    else:

        comando = [
            "ping",
            "-c", "4",
            destino
        ]

    try:

        resultado = subprocess.run(
            comando,
            capture_output=True,
            text=True,
            encoding="cp850" if sistema == "windows" else "utf-8",
            errors="replace",
            timeout=12
        )

        salida = resultado.stdout + resultado.stderr

        # ----------------------------------
        # DETECTAR PAQUETES ENVIADOS
        # ----------------------------------

        enviados = re.search(
            r"(?:enviados|sent)\s*=\s*(\d+)",
            salida,
            re.IGNORECASE
        )

        recibidos = re.search(
            r"(?:recibidos|received)\s*=\s*(\d+)",
            salida,
            re.IGNORECASE
        )

        # ----------------------------------
        # CALCULAR PERDIDA DE PAQUETES
        # ----------------------------------

        if enviados and recibidos:

            total_enviados = int(enviados.group(1))
            total_recibidos = int(recibidos.group(1))

            if total_enviados > 0:

                perdida = round(
                    (
                        (total_enviados - total_recibidos)
                        / total_enviados
                    ) * 100
                )

            else:
                perdida = None

        else:

            perdida_match = re.search(
                r"(\d+)%\s*(?:perdidos|loss)",
                salida,
                re.IGNORECASE
            )

            perdida = (
                int(perdida_match.group(1))
                if perdida_match
                else None
            )

        # ----------------------------------
        # DETECTAR LATENCIA PROMEDIO
        # ----------------------------------

        latencia = re.search(
            r"(?:Media|Average|Promedio)\s*=\s*(\d+)\s*ms",
            salida,
            re.IGNORECASE
        )

        tiempo = (
            int(latencia.group(1))
            if latencia
            else None
        )

        # ----------------------------------
        # DETERMINAR CONECTIVIDAD
        # ----------------------------------

        if recibidos:

            conectado = int(recibidos.group(1)) > 0

        else:

            conectado = bool(
                re.search(r"TTL\s*=", salida, re.IGNORECASE)
            )

        return {
            "conectado": conectado,
            "perdida": perdida,
            "latencia": tiempo,
            "salida": salida
        }

    except subprocess.TimeoutExpired:

        return {
            "conectado": False,
            "perdida": None,
            "latencia": None,
            "salida": "Tiempo de espera agotado."
        }

    except (OSError, subprocess.SubprocessError):

        return {
            "conectado": False,
            "perdida": None,
            "latencia": None,
            "salida": "Error al ejecutar la prueba."
        }




# ==========================================
# 4. DIAGNOSTICO BASICO PARA TELEFONOS
# ==========================================

@app.route("/api/mobile-diagnostico", methods=["GET"])
def diagnostico_movil():
    """Comprueba el acceso desde el móvil e identifica la IP pública observada."""
    # Render coloca la IP pública del cliente en X-Forwarded-For.
    # Se toma el primer valor de la cadena, que corresponde al cliente original.
    ip_publica = None
    forwarded_for = request.headers.get("X-Forwarded-For", "")

    if forwarded_for:
        candidato = forwarded_for.split(",")[0].strip()
        try:
            import ipaddress
            ip_publica = str(ipaddress.ip_address(candidato))
        except ValueError:
            ip_publica = None

    return jsonify({
        "ok": True,
        "servicio": "NETCHECK",
        "mensaje": "El servidor NETCHECK respondió correctamente.",
        "ip_publica": ip_publica
    })


# ==========================================
# 4. PAGINA PRINCIPAL
# ==========================================

@app.route("/")
def inicio():

    return render_template(
        "index.html",
        results=None
    )


# ==========================================
# 5. EJECUTAR DIAGNOSTICO DE RED
# ==========================================

@app.route("/diagnostico", methods=["POST"])
def diagnostico():

    # Obtener informacion de la red
    ip = obtener_ip()
    gateway = obtener_gateway()

    # ----------------------------------
    # PRUEBA DE PUERTA DE ENLACE
    # ----------------------------------

    if gateway != "No disponible":

        prueba_gateway = probar_ping(gateway)

    else:

        prueba_gateway = {
            "conectado": False,
            "perdida": None,
            "latencia": None,
            "salida": "Gateway no identificado."
        }

    # ----------------------------------
    # PRUEBA DE CONEXION EXTERNA
    # ----------------------------------

    prueba_internet = probar_ping(DESTINO_INTERNET)

    # ----------------------------------
    # ESTADO DEL GATEWAY
    # ----------------------------------

    if gateway == "No disponible":

        estado_gateway = "No identificado"

    elif prueba_gateway["conectado"]:

        estado_gateway = "Conectado"

    else:

        estado_gateway = "Sin respuesta"

    # ----------------------------------
    # ESTADO DE INTERNET
    # ----------------------------------

    if prueba_internet["conectado"]:

        estado_internet = "Conectado"

    else:

        estado_internet = "Sin respuesta"

    # ----------------------------------
    # LATENCIA Y PERDIDA DE PAQUETES
    # ----------------------------------

    latencia = prueba_internet["latencia"]
    perdida = prueba_internet["perdida"]

    # ----------------------------------
    # DIAGNOSTICO GENERAL
    # ----------------------------------

    if ip == "No disponible":

        estado_general = "IP no identificada"

        mensaje = (
            "No fue posible obtener la direccion IP local "
            "del dispositivo."
        )

    elif gateway == "No disponible":

        estado_general = "Gateway no identificado"

        mensaje = (
            "No se pudo identificar la puerta de enlace "
            "predeterminada de la red."
        )

    elif not prueba_gateway["conectado"]:

        estado_general = "Problemas en la red local"

        mensaje = (
            "No se recibio respuesta del Gateway. "
            "Verifica la conexion con el router."
        )

    elif not prueba_internet["conectado"]:

        estado_general = "Sin conexion externa"

        mensaje = (
            "El Gateway responde, pero no se obtuvo "
            "respuesta de la direccion externa."
        )

    elif perdida is not None and perdida > 0:

        estado_general = "Conexion con perdida de paquetes"

        mensaje = (
            f"Se detecto una perdida del {perdida}% "
            "durante la prueba de conectividad."
        )

    elif latencia is not None and latencia > 150:

        estado_general = "Conexion con latencia elevada"

        mensaje = (
            f"La latencia promedio es de {latencia} ms. "
            "Se recomienda revisar el rendimiento de la red."
        )

    else:

        estado_general = "Conexion estable"

        mensaje = (
            "Las pruebas finalizaron correctamente. "
            "La red local y la conexion externa responden."
        )

    # ==================================
    # 6. ORGANIZAR RESULTADOS
    # ==================================

    resultados = {

        "ip": ip,

        "gateway": gateway,

        "internet": estado_internet,

        "latencia": (
            f"{latencia} ms"
            if latencia is not None
            else "No disponible"
        ),

        "gateway_result": estado_gateway,

        "internet_result": estado_internet,

        "packet_loss": (
            f"{perdida} %"
            if perdida is not None
            else "No disponible"
        ),

        "general_status": estado_general,

        "general_message": mensaje

    }

    # Enviar resultados a la pagina HTML

    return render_template(
        "index.html",
        results=resultados
    )


# ==========================================
# 7. INICIAR APLICACION
# ==========================================

if __name__ == "__main__":
    import os

    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", 5000)),
        debug=False
    )