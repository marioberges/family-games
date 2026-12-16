# The game server has no dependencies, so there is nothing to install:
# copy the files and run them.
FROM node:22-alpine
WORKDIR /app
COPY . .
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
EXPOSE 3000
# Runs as root so it can write to the Fly.io volume mounted at /data.
CMD ["node", "server.js"]
