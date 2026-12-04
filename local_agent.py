from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import subprocess
import socket
import json
import re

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
    """Ejecuta cuatro pings y devuelve salida y métricas reales."""
    try:
        proceso = subprocess.run(
            ["ping", "-n", "4", "-w", "2000", destino],
            capture_output=True,
            timeout=12
        )
        salida_bytes = proceso.stdout + proceso.stderr

        # La consola de Windows suele utilizar CP850.
        try:
            salida = salida_bytes.decode("cp850", errors="replace")
        except Exception:
            salida = salida_bytes.decode(errors="replace")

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

        if perdida_match:
            perdida = int(perdida_match.group(1))
        elif total_enviados:
            perdida = round(
                (total_enviados - total_recibidos) / total_enviados * 100
            )
        else:
            perdida = None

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
        if self.path != "/diagnostico":
            self.send_error(404, "Ruta no encontrada")
            return

        origen = self.headers.get("Origin", "")
        # También permite la prueba directa local sin encabezado Origin.
        if origen and origen not in ORIGENES_PERMITIDOS:
            self.send_error(403, "Origen no autorizado")
            return

        try:
            ip = obtener_ip_local()
            gateway = obtener_gateway()
            ping_gateway = ejecutar_ping(gateway)
            ping_internet = ejecutar_ping(DESTINO_INTERNET)

            self.responder(200, {
                "ip": ip,
                "gateway": gateway,
                "gateway_ok": ping_gateway["ok"],
                "gateway_latency": ping_gateway["latencia"],
                "gateway_loss": ping_gateway["perdida"],
                "internet_ok": ping_internet["ok"],
                "internet_latency": ping_internet["latencia"],
                "internet_loss": ping_internet["perdida"],
                "gateway_ping": ping_gateway["salida"],
                "internet_ping": ping_internet["salida"]
            })
        except Exception as error:
            self.responder(500, {"error": str(error)})

    def log_message(self, formato, *args):
        print("[NETCHECK]", formato % args)


if __name__ == "__main__":
    servidor = ThreadingHTTPServer((HOST, PORT), NetcheckAgent)
    print(f"NETCHECK Agent activo en http://{HOST}:{PORT}")
    print("Dejá esta ventana abierta mientras utilizás el diagnóstico.")
    servidor.serve_forever()
