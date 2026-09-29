FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
RUN useradd --create-home app && chown -R app /app
USER app

EXPOSE 8000
# On every start: apply migrations, add the starter quiz if the DB is empty,
# then serve. ONE worker on purpose: live games live in this process's memory.
# --proxy-headers: trust Caddy's X-Forwarded-For so rate limits see real IPs.
CMD ["sh", "-c", "python migrate.py && python seed.py && exec uvicorn main:app --host 0.0.0.0 --port 8000 --workers 1 --proxy-headers --forwarded-allow-ips='*'"]
