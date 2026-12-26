from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from functools import partial
root=Path(__file__).resolve().parents[2]/'build'/'tunnel-trio'
with ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root))) as http:
    (root/'url.txt').write_text('http://127.0.0.1:%s/'%http.server_port,encoding='ascii')
    http.serve_forever()
