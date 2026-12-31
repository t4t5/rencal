FROM ubuntu:24.04

ARG JUST_VERSION=1.59.0
ENV DEBIAN_FRONTEND=noninteractive
ENV RUSTUP_HOME=/usr/local/rustup
ENV PATH=/usr/local/cargo/bin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
ENV RENCAL_CI_IMAGE=1

SHELL ["/bin/bash", "-euo", "pipefail", "-c"]

RUN apt-get update && apt-get install -y --no-install-recommends \
      binutils \
      build-essential \
      ca-certificates \
      curl \
      desktop-file-utils \
      file \
      git \
      jq \
      libarchive-tools \
      libgtk-4-dev \
      libssl-dev \
      lld \
      mold \
      pkg-config \
      python3 \
      xz-utils \
      zstd \
    && rm -rf /var/lib/apt/lists/* \
    && git config --system --add safe.directory '*'

# Install Node.js matching .node-version and pnpm 10.
COPY .node-version /tmp/.node-version
RUN major="$(tr -d '[:space:]' < /tmp/.node-version)"; \
    case "$(uname -m)" in \
      x86_64) node_arch=x64 ;; \
      aarch64) node_arch=arm64 ;; \
      *) echo "Unsupported arch: $(uname -m)" >&2; exit 1 ;; \
    esac; \
    node_ver="$(curl -fsSL --retry 3 https://nodejs.org/dist/index.json \
      | jq -er --arg m "v${major}." 'first(.[] | select(.version | startswith($m)) | .version)')"; \
    curl -fsSL --retry 3 "https://nodejs.org/dist/${node_ver}/node-${node_ver}-linux-${node_arch}.tar.xz" \
      | tar -xJ --strip-components=1 -C /usr/local; \
    npm install -g pnpm@10; \
    rm -f /tmp/.node-version

# Install Rust stable + clippy in /usr/local so runtime CARGO_HOME stays at $HOME/.cargo for rust-cache.
RUN CARGO_HOME=/usr/local/cargo curl -fsSL --retry 3 https://sh.rustup.rs \
      | CARGO_HOME=/usr/local/cargo sh -s -- -y --no-modify-path --profile minimal --default-toolchain stable --component clippy; \
    chmod -R a+rX /usr/local/rustup /usr/local/cargo

# Install just.
RUN arch="$(uname -m)"; \
    curl -fsSL --retry 3 "https://github.com/casey/just/releases/download/${JUST_VERSION}/just-${JUST_VERSION}-${arch}-unknown-linux-musl.tar.gz" \
      | tar -xz -C /usr/local/bin just

# Install the pinned NSH CLI verified against app/nsh-tools.json.
COPY app/nsh-tools.json /tmp/nsh-tools.json
RUN case "$(uname -m)" in \
      x86_64) target=linux-x86_64 ;; \
      aarch64) target=linux-arm64 ;; \
      *) echo "Unsupported arch: $(uname -m)" >&2; exit 1 ;; \
    esac; \
    version="$(jq -er .version /tmp/nsh-tools.json)"; \
    digest="$(jq -er --arg t "$target" '.[$t]' /tmp/nsh-tools.json)"; \
    curl -fsSL --retry 3 "https://github.com/longbridge/nsh/releases/download/v${version}/nsh-${target}.tar.gz" -o /tmp/nsh.tar.gz; \
    echo "${digest}  /tmp/nsh.tar.gz" | sha256sum -c -; \
    tar -xzf /tmp/nsh.tar.gz -C /tmp; \
    install -m 755 /tmp/nsh/bin/nsh /usr/local/bin/nsh; \
    install -d /usr/local/share; \
    printf '%s\n' "$version" > /usr/local/share/nsh-version; \
    rm -rf /tmp/nsh /tmp/nsh.tar.gz /tmp/nsh-tools.json
