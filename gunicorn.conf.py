import os

port = os.environ.get("PORT", "5000")
bind = f"0.0.0.0:{port}"
workers = 1
threads = 4
worker_class = "gthread"
timeout = 120
accesslog = "-"
errorlog = "-"
