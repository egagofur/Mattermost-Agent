# Docker & Docker Compose Recipe

Run `mattermost-agent` Cron Scheduler (`mattermost cron start`) or Web UI (`mattermost-ui`) as a standalone container.

## `Dockerfile`

```dockerfile
FROM node:20-slim

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN npm run build

CMD ["node", "dist/cli/index.js", "cron", "start"]
```

## `docker-compose.yml`

```yaml
services:
  mattermost-cron:
    build: .
    restart: unless-stopped
    env_file:
      - .env
    volumes:
      - ./channels.yml:/app/channels.yml:ro
      - ./cron.yml:/app/cron.yml
      - ./data:/app/data
```
