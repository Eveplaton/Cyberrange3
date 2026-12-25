FROM node:24-alpine AS ui
WORKDIR /src
COPY package*.json ./
RUN npm ci
COPY main.tsx style.* index.html ./
RUN npm run build
FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && mkdir /data && chown 10001 /data
COPY app.py .
COPY --from=ui /src/dist ./dist
USER 10001
ENV DB=/data/game.db
CMD ["uvicorn","app:app","--host","0.0.0.0","--port","8000"]
