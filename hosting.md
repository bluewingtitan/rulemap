# Self-hosting Rulemap

Choose Docker or Docker Compose. Both examples bind Rulemap to localhost and
keep the SQLite database and generated encryption key in a persistent volume.

## Docker

```sh
docker pull ghcr.io/bluewingtitan/rulemap:latest
docker run -d --name rulemap --restart unless-stopped \
  -p 127.0.0.1:3000:3000 \
  -v rulemap-data:/data \
  ghcr.io/bluewingtitan/rulemap:latest
```

## Docker Compose

Save this as `compose.yaml`.

```yaml
services:
  rulemap:
    image: ghcr.io/bluewingtitan/rulemap:latest
    restart: unless-stopped
    ports:
      - "127.0.0.1:3000:3000"
    volumes:
      - rulemap-data:/data

volumes:
  rulemap-data:
    name: rulemap-data
```

Run `docker compose up -d` in the same directory.

## First setup

Open [Rulemap](http://127.0.0.1:3000) on the Docker host. For a remote server,
run `ssh -L 3000:127.0.0.1:3000 user@your-server` locally and open the same link.

Create the first administrator and enter your AI provider API key. The defaults
use OpenRouter. Complete setup before exposing Rulemap through an HTTPS reverse
proxy. The first person to finish setup becomes the administrator.

Back up the entire `rulemap-data` volume while Rulemap is stopped. It contains
the database and the key needed to decrypt saved credentials.

## Updates

With Compose, run `docker compose pull && docker compose up -d`. With Docker,
run the pull command above, then `docker stop rulemap && docker rm rulemap`
and repeat the `docker run` command with the same volume.
