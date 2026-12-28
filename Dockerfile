# Optional. The project does not need Docker; this is for whoever prefers a closed box.
#   docker build -t reels .
#   docker run --rm reels smoke
#   docker run --rm -v "$PWD/content:/app/content" -v "$PWD/out:/app/out" -v "$PWD/editorial:/app/editorial" reels render --input content/story.json
FROM node:22-bookworm-slim
# chromium brings the system libraries that any browser needs; setup decides which browser draws best
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg chromium ca-certificates curl bzip2 && rm -rf /var/lib/apt/lists/*
ENV ONNXRUNTIME_NODE_INSTALL=skip
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN node bin/reels.mjs setup
ENTRYPOINT ["node", "bin/reels.mjs"]
CMD ["--help"]
