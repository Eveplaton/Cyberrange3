FROM node:24-alpine AS build
WORKDIR /src
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM nginx:alpine AS ui
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/dist /usr/share/nginx/html

FROM python:3.13-slim AS api
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && mkdir /data && chown 10001 /data
COPY backend/ ./backend/
USER 10001
ENV DB=/data/game.db
CMD ["uvicorn","backend.app:app","--host","0.0.0.0","--port","8000","--no-proxy-headers"]

FROM api AS worker
USER root
COPY --from=docker:27-cli /usr/local/bin/docker /usr/local/bin/docker
CMD ["python","-m","backend.worker"]

FROM python:3.13-alpine AS lesson
COPY backend/lesson.py /lesson.py
USER 10001
ENTRYPOINT ["python","-B","/lesson.py"]
