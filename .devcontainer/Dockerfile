FROM node:26-bookworm

ARG PLAYWRIGHT_VERSION=1.66.1
ARG PLAYWRIGHT_MCP_VERSION=0.0.88
ARG CLAUDE_CODE_VERSION=2.1.358

# ffmpeg serve a preparare file WAV da dare in pasto al microfono finto di Chromium.
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    zsh sudo git openssh-client curl less nano jq ripgrep ffmpeg locales \
  && sed -i 's/^# *\(it_IT.UTF-8\|en_US.UTF-8\)/\1/' /etc/locale.gen && locale-gen \
  && rm -rf /var/lib/apt/lists/*

ENV LANG=en_US.UTF-8 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    NODE_PATH=/usr/local/lib/node_modules

# Browser per le prove visive: Chromium, Firefox e WebKit (il motore di Safari).
RUN npm install -g playwright@${PLAYWRIGHT_VERSION} \
  && playwright install --with-deps chromium firefox webkit \
  && ln -s "$(node -p "require('playwright').chromium.executablePath()")" /usr/local/bin/chromium \
  && chmod -R a+rX /ms-playwright \
  && rm -rf /var/lib/apt/lists/*

RUN npm install -g \
    @playwright/mcp@${PLAYWRIGHT_MCP_VERSION} \
    @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} \
  && npm cache clean --force
COPY playwright-mcp.json /etc/playwright-mcp.json

# L'utente "node" dell'immagine diventa "devcontainer". L'UID viene poi allineato
# a quello dell'host da updateRemoteUserUID.
RUN groupmod -n devcontainer node \
  && usermod -l devcontainer -d /home/devcontainer -m -s /usr/bin/zsh node \
  && echo 'devcontainer ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/devcontainer \
  && chmod 0440 /etc/sudoers.d/devcontainer
COPY --chown=devcontainer:devcontainer zshrc /home/devcontainer/.zshrc

ENV SHELL=/usr/bin/zsh
USER devcontainer
