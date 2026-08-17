# Root entrypoint for Render / Gunicorn / WSGI
import sys, os
os.environ["PYTHONUNBUFFERED"] = "1"
sys.path.insert(0, os.path.abspath("backend"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from backend.app import app

if __name__ == '__main__':
    port = int(os.environ.get("PORT", 5000))
    print(f"Server running on port {port}", flush=True)
    app.run(host="0.0.0.0", port=port)
