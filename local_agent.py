from http.server import BaseHTTPRequestHandler, HTTPServer
import subprocess
import socket
import json
import re

class NetcheckAgent(BaseHTTPRequestHandler):

    def do_GET(self):
        if self.path != "/diagnostico":
            self.send_error(404)
            return

        try:
            gateway = subprocess.check_output(
                ["powershell", "-Command",
                 "(Get-NetRoute -DestinationPrefix '0.0.0.0/0' | "
                 "Sort-Object RouteMetric | Select-Object -First 1).NextHop"],
                text=True
            ).strip()

            ip = socket.gethostbyname(socket.gethostname())

            ping = subprocess.run(
                ["ping", "-n", "5", gateway],
                capture_output=True,
                text=True
            )

            respuesta = {
                "ip": ip,
                "gateway": gateway,
                "ping": ping.stdout
            }

            datos = json.dumps(respuesta).encode()

            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin",
                             "https://netcheck-a30j.onrender.com")
            self.send_header("Content-Length", str(len(datos)))
            self.end_headers()
            self.wfile.write(datos)

        except Exception as error:
            self.send_error(500, str(error))


servidor = HTTPServer(("127.0.0.1", 8765), NetcheckAgent)

print("NETCHECK Agent activo en el puerto 8765")
servidor.serve_forever()