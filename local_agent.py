
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import subprocess
import socket
import json

ORIGENES_PERMITIDOS = [
    "https://netcheck-2.onrender.com",
    "https://netcheck-1.onrender.com",
    "https://netcheck-a30j.onrender.com",
    "http://127.0.0.1:5000"
]


class NetcheckAgent(BaseHTTPRequestHandler):

    def enviar_json(self, codigo, respuesta):
        datos = json.dumps(respuesta).encode("utf-8")
        origen = self.headers.get("Origin", "")

        self.send_response(codigo)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

        if origen in ORIGENES_PERMITIDOS:
            self.send_header("Access-Control-Allow-Origin", origen)
            self.send_header("Vary", "Origin")

        self.send_header("Content-Length", str(len(datos)))
        self.end_headers()
        self.wfile.write(datos)

    def do_OPTIONS(self):
        origen = self.headers.get("Origin", "")

        if origen not in ORIGENES_PERMITIDOS:
            self.send_error(403)
            return

        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", origen)
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Vary", "Origin")
        self.end_headers()

    def do_GET(self):
        if self.path != "/diagnostico":
            self.send_error(404)
            return

        origen = self.headers.get("Origin", "")

        if origen not in ORIGENES_PERMITIDOS:
            self.send_error(403)
            return

        try:
            # Obtener puerta de enlace
            gateway = subprocess.check_output(
                [
                    "powershell",
                    "-NoProfile",
                    "-Command",
                    "(Get-NetRoute -DestinationPrefix '0.0.0.0/0' "
                    "| Sort-Object RouteMetric "
                    "| Select-Object -First 1).NextHop"
                ],
                text=True,
                timeout=10
            ).strip()

            # Obtener IP local
            conexion = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            conexion.connect(("8.8.8.8", 80))
            ip = conexion.getsockname()[0]
            conexion.close()

            # Probar conexión con el gateway
            ping = subprocess.run(
                ["ping", "-n", "5", gateway],
                capture_output=True,
                text=True,
                timeout=15
            )

            resultado = {
                "ip": ip,
                "gateway": gateway,
                "ping": ping.stdout,
                "gateway_ok": ping.returncode == 0
            }

            self.enviar_json(200, resultado)

        except Exception as error:
            self.enviar_json(500, {
                "error": str(error)
            })


servidor = ThreadingHTTPServer(
    ("127.0.0.1", 8765),
    NetcheckAgent
)

print("NETCHECK Agent activo en http://127.0.0.1:8765")
servidor.serve_forever()
