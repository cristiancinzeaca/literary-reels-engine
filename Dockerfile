# Optional. The project runs without Docker; this is for whoever prefers a closed box.
#   docker build -t reels .
#   docker run --rm -v "$PWD/content:/app/content" -v "$PWD/out:/app/out" -v "$PWD/editorial:/app/editorial" reels render --input content/story.json
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg chromium ca-certificates curl bzip2 && rm -rf /var/lib/apt/lists/*
ENV REELS_BROWSER=/usr/bin/chromium ONNXRUNTIME_NODE_INSTALL=skip
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN node bin/reels.mjs setup
ENTRYPOINT ["node", "bin/reels.mjs"]
CMD ["--help"]
