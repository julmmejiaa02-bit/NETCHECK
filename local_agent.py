
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
import subprocess
import socket
import json
import re
import urllib.request
import time

HOST = "127.0.0.1"
PORT = 8765
DESTINO_INTERNET = "1.1.1.1"
URL_PRUEBA = "https://www.gstatic.com/generate_204"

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

        salida = (proceso.stdout + proceso.stderr).decode(
            "cp850", errors="replace"
        )

        enviados = re.search(
            r"(?:enviados|sent)\s*=\s*(\d+)", salida, re.I
        )
        recibidos = re.search(
            r"(?:recibidos|received)\s*=\s*(\d+)", salida, re.I
        )
        perdida_match = re.search(
            r"(\d+)\s*%\s*(?:perdidos|perdida|loss)", salida, re.I
        )
        media = re.search(
            r"(?:Media|Promedio|Average)\s*=\s*(\d+)\s*ms",
            salida, re.I
        )

        total_enviados = int(enviados.group(1)) if enviados else 4
        total_recibidos = int(recibidos.group(1)) if recibidos else (
            0 if proceso.returncode else 4
        )

        perdida = int(perdida_match.group(1)) if perdida_match else (
            round((total_enviados - total_recibidos) /
                  total_enviados * 100) if total_enviados else None
        )

        return {
            "ok": total_recibidos > 0,
            "latencia": int(media.group(1)) if media else None,
            "perdida": perdida,
            "enviados": total_enviados,
            "recibidos": total_recibidos,
            "salida": salida
        }

    except Exception as error:
        return {
            "ok": False,
            "latencia": None,
            "perdida": 100,
            "enviados": 4,
            "recibidos": 0,
            "salida": str(error)
        }


def comprobar_internet_https():
    """Comprueba Internet mediante HTTPS y mide el tiempo de respuesta."""
    destinos = [
        "https://www.gstatic.com/generate_204",
        "https://www.cloudflare.com/cdn-cgi/trace"
    ]

    ultimo_error = "No se pudo conectar a los servidores externos."

    for url in destinos:
        try:
            solicitud = urllib.request.Request(
                url,
                headers={"User-Agent": "NETCHECK/1.0"}
            )

            inicio = time.perf_counter()

            with urllib.request.urlopen(solicitud, timeout=8) as respuesta:
                estado = respuesta.status

            latencia = round(
                (time.perf_counter() - inicio) * 1000
            )

            return {
                "ok": 200 <= estado < 400,
                "latencia": latencia,
                "http_status": estado,
                "destino": url,
                "error": None
            }

        except Exception as error:
            ultimo_error = str(error)

    return {
        "ok": False,
        "latencia": None,
        "http_status": None,
        "destino": None,
        "error": ultimo_error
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
        "powershell",
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "(Get-NetRoute -AddressFamily IPv4 "
        "-DestinationPrefix '0.0.0.0/0' "
        "| Sort-Object RouteMetric, InterfaceMetric "
        "| Select-Object -First 1 -ExpandProperty NextHop)"
    ]

    resultado = subprocess.run(
        comando,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=10
    )

    if resultado.returncode != 0 or not resultado.stdout.strip():
        raise RuntimeError("No se pudo identificar la puerta de enlace.")

    return resultado.stdout.strip()


class NetcheckAgent(BaseHTTPRequestHandler):

    def responder(self, codigo, contenido):
        origen = self.headers.get("Origin", "")
        cuerpo = json.dumps(
            contenido, ensure_ascii=False
        ).encode("utf-8")

        self.send_response(codigo)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")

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
        ruta = urlsplit(self.path).path

        if ruta != "/diagnostico":
            self.send_error(404, "Ruta no encontrada")
            return

        origen = self.headers.get("Origin", "")

        if origen and origen not in ORIGENES_PERMITIDOS:
            self.send_error(403, "Origen no autorizado")
            return

        try:
            ip = obtener_ip_local()
            gateway = obtener_gateway()

            ping_gateway = ejecutar_ping(gateway)
            ping_internet = ejecutar_ping(DESTINO_INTERNET)
            prueba_https = comprobar_internet_https()

            resultado = {
                "ip": ip,
                "gateway": gateway,

                "gateway_ok": ping_gateway["ok"],
                "gateway_latency": ping_gateway["latencia"],
                "gateway_loss": ping_gateway["perdida"],
                "gateway_sent": ping_gateway["enviados"],
                "gateway_received": ping_gateway["recibidos"],
                "gateway_ping": ping_gateway["salida"],

                "internet_ok": prueba_https["ok"],
                "internet_latency": prueba_https["latencia"],
                "internet_http_status": prueba_https["http_status"],
                "internet_target": prueba_https["destino"],
                "internet_error": prueba_https["error"],

                "internet_ping_ok": ping_internet["ok"],
                "internet_ping_latency": ping_internet["latencia"],
                "internet_loss": ping_internet["perdida"],
                "internet_sent": ping_internet["enviados"],
                "internet_received": ping_internet["recibidos"],
                "internet_ping": ping_internet["salida"]
            }

            self.responder(200, resultado)

        except Exception as error:
            self.responder(500, {"error": str(error)})

    def log_message(self, formato, *args):
        print("[NETCHECK]", formato % args)


if __name__ == "__main__":
    servidor = ThreadingHTTPServer((HOST, PORT), NetcheckAgent)

    print("---------------------------------------")
    print("       NETCHECK - NETWORK ANALYZER")
    print("---------------------------------------")
    print(f"Agente activo en http://{HOST}:{PORT}")
    print("Prueba HTTPS y conectividad habilitadas.")
    print("No cierres esta ventana.")
    print("---------------------------------------")

    servidor.serve_forever()
