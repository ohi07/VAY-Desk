FROM node:22-alpine AS ui
WORKDIR /ui
RUN npm install --no-save react@19.1.0 react-dom@19.1.0 esbuild@0.25.5 lucide-react@0.468.0
COPY web/ .
RUN mkdir dist && cp index.html style.css dist/ && ./node_modules/.bin/esbuild main.jsx --bundle --minify --outfile=dist/app.js

FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py .
COPY --from=ui /ui/dist dist
USER 10001
CMD ["uvicorn","app:app","--host","0.0.0.0","--port","8000"]
