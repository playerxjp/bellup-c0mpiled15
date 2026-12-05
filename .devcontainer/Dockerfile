# 作業用イメージには Git と mise だけを入れる。Node.js・pnpm の版は mise.toml に集約する（bootstrap 1.8）。
FROM mcr.microsoft.com/devcontainers/base:ubuntu-24.04

USER vscode
RUN curl -fsSL https://mise.run | sh \
  && echo 'eval "$(~/.local/bin/mise activate bash)"' >> ~/.bashrc
ENV PATH="/home/vscode/.local/bin:/home/vscode/.local/share/mise/shims:${PATH}"
