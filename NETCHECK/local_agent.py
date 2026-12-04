from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
import subprocess
import socket
import json
import re
import time
import urllib.request
import urllib.error

HOST = "127.0.0.1"
PORT = 8765
DESTINO_INTERNET = "1.1.1.1"

ORIGENES_PERMITIDOS = {
    "https://netcheck-a30j.onrender.com",
    "https://netcheck-1.onrender.com",
    "https://netcheck-2.onrender.com",
    "https://netcheck-3.onrender.com",
    "http://127.0.0.1:5000",
    "http://localhost:5000",
}


def ejecutar_ping(destino):
    try:
        proceso = subprocess.run(
            ["ping", "-n", "4", "-w", "2000", destino],
            capture_output=True,
            timeout=12
        )
        salida_bytes = proceso.stdout + proceso.stderr
        salida = salida_bytes.decode("cp850", errors="replace")

        enviados = re.search(
            r"(?:enviados|sent)\s*=\s*(\d+)", salida, re.IGNORECASE
        )
        recibidos = re.search(
            r"(?:recibidos|received)\s*=\s*(\d+)", salida, re.IGNORECASE
        )
        perdida_match = re.search(
            r"(\d+)\s*%\s*(?:perdidos|perdida|loss)", salida, re.IGNORECASE
        )
        media = re.search(
            r"(?:Media|Promedio|Average)\s*=\s*(\d+)\s*ms",
            salida, re.IGNORECASE
        )

        total_enviados = int(enviados.group(1)) if enviados else 4
        total_recibidos = int(recibidos.group(1)) if recibidos else (
            0 if proceso.returncode else 4
        )
        perdida = (
            int(perdida_match.group(1)) if perdida_match
            else round((total_enviados - total_recibidos) / total_enviados * 100)
            if total_enviados else None
        )
        latencia = int(media.group(1)) if media else None

        return {
            "ok": total_recibidos > 0,
            "latencia": latencia,
            "perdida": perdida,
            "enviados": total_enviados,
            "recibidos": total_recibidos,
            "salida": salida
        }

    except subprocess.TimeoutExpired:
        return {
            "ok": False, "latencia": None, "perdida": 100,
            "enviados": 4, "recibidos": 0,
            "salida": "La prueba agotó el tiempo de espera."
        }
    except Exception as error:
        return {
            "ok": False, "latencia": None, "perdida": None,
            "enviados": 0, "recibidos": 0, "salida": str(error)
        }


def obtener_ip_local():
    conexion = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        conexion.connect((DESTINO_INTERNET, 80))
        return conexion.getsockname()[0]
    finally:
        conexion.close()


def obtener_gateway():
    comando = [
        "powershell", "-NoProfile", "-NonInteractive", "-Command",
        "(Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' "
        "| Sort-Object RouteMetric,InterfaceMetric "
        "| Select-Object -First 1 -ExpandProperty NextHop)"
    ]
    resultado = subprocess.run(
        comando, capture_output=True, text=True,
        encoding="utf-8", errors="replace", timeout=10
    )
    if resultado.returncode != 0 or not resultado.stdout.strip():
        raise RuntimeError("No se pudo identificar la puerta de enlace.")
    return resultado.stdout.strip()


def comprobar_internet_https():
    """
    Comprueba acceso real a Internet mediante HTTPS y mide el tiempo
    de respuesta de la solicitud. Esto funciona aunque la red bloquee ICMP.
    """
    destinos = [
        "https://www.gstatic.com/generate_204",
        "https://www.cloudflare.com/cdn-cgi/trace"
    ]

    ultimo_error = "No se pudo completar la comprobación HTTPS."

    for url in destinos:
        inicio = time.perf_counter()
        try:
            solicitud = urllib.request.Request(
                url,
                headers={"User-Agent": "NETCHECK/1.0"}
            )
            with urllib.request.urlopen(solicitud, timeout=7) as respuesta:
                codigo = respuesta.status
                respuesta.read(128)
            duracion = round((time.perf_counter() - inicio) * 1000, 1)

            if 200 <= codigo < 400:
                return {
                    "ok": True,
                    "latencia": duracion,
                    "codigo_http": codigo,
                    "destino": url,
                    "error": None
                }

            ultimo_error = f"Respuesta HTTP inesperada: {codigo}"

        except Exception as error:
            ultimo_error = str(error)

    return {
        "ok": False,
        "latencia": None,
        "codigo_http": None,
        "destino": None,
        "error": ultimo_error
    }


class NetcheckAgent(BaseHTTPRequestHandler):

    def responder(self, codigo, contenido):
        origen = self.headers.get("Origin", "")
        cuerpo = json.dumps(contenido, ensure_ascii=False).encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        if origen in ORIGENES_PERMITIDOS:
            self.send_header("Access-Control-Allow-Origin", origen)
            self.send_header("Vary", "Origin")
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def do_OPTIONS(self):
        origen = self.headers.get("Origin", "")
        if origen not in ORIGENES_PERMITIDOS:
            self.send_error(403, "Origen no autorizado")
            return
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", origen)
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Max-Age", "600")
        self.send_header("Vary", "Origin")
        self.end_headers()

    def do_GET(self):
        # urlsplit elimina los parámetros ?... para validar solo la ruta.
        ruta = urlsplit(self.path).path.rstrip("/") or "/"
        if ruta != "/diagnostico":
            self.responder(404, {
                "error": "Ruta no encontrada",
                "ruta_recibida": ruta,
                "ruta_esperada": "/diagnostico"
            })
            return

        origen = self.headers.get("Origin", "")
        # Sin Origin se permite la prueba directa desde el mismo equipo.
        if origen and origen not in ORIGENES_PERMITIDOS:
            self.responder(403, {"error": "Origen no autorizado", "origen": origen})
            return

        try:
            ip = obtener_ip_local()
            gateway = obtener_gateway()
            ping_gateway = ejecutar_ping(gateway)
            ping_internet = ejecutar_ping(DESTINO_INTERNET)
            prueba_https = comprobar_internet_https()

            self.responder(200, {
                "ip": ip,
                "gateway": gateway,

                "gateway_ok": ping_gateway["ok"],
                "gateway_latency": ping_gateway["latencia"],
                "gateway_loss": ping_gateway["perdida"],
                "gateway_sent": ping_gateway["enviados"],
                "gateway_received": ping_gateway["recibidos"],

                # El estado de Internet se determina por HTTPS, no solo por ICMP.
                "internet_ok": prueba_https["ok"],
                "internet_latency": prueba_https["latencia"],
                "internet_method": "HTTPS",
                "internet_http_status": prueba_https["codigo_http"],
                "internet_target": prueba_https["destino"],
                "internet_error": prueba_https["error"],

                # Ping externo se conserva como una prueba independiente.
                "internet_ping_ok": ping_internet["ok"],
                "internet_ping_latency": ping_internet["latencia"],
                "internet_loss": ping_internet["perdida"],
                "internet_sent": ping_internet["enviados"],
                "internet_received": ping_internet["recibidos"],

                "gateway_ping": ping_gateway["salida"],
                "internet_ping": ping_internet["salida"]
            })
        except Exception as error:
            self.responder(500, {"error": str(error)})

    def log_message(self, formato, *args):
        print("[NETCHECK]", formato % args)


if __name__ == "__main__":
    servidor = ThreadingHTTPServer((HOST, PORT), NetcheckAgent)
    print("=" * 48)
    print("NETCHECK - AGENTE LOCAL")
    print(f"Activo en http://{HOST}:{PORT}")
    print("Endpoint: /diagnostico")
    print("Dejá esta ventana abierta durante las pruebas.")
    print("=" * 48)
    servidor.serve_forever()
