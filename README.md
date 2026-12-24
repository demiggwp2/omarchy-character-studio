# Omarchy Character Studio

A local-first, FlowGPT-style AI character, roleplay, and story generator studio designed for **Omarchy Linux** (`~/ai/omarchy-character-studio`).

Inspired by the chatbot taxonomy and interaction patterns in `arXiv:2601.14324v1`, it runs 100% locally against your own OpenAI-compatible LLM runtime (Ollama, `llama.cpp` / `omarchy-local-ai`, vLLM, or LM Studio) with SQLite WAL persistence.

## Features

- **4 Functional Modes (RQ1)**: AI Character (roleplay), Story Generator, Image Prompt Director, and Custom System Agent.
- **Persona & Invitation Builder (RQ2)**: Custom identity/role, personality traits, first greeting message, clickable starter activities, tags, and local avatar uploads.
- **Local Boundary & Content-Flagging Layer (RQ3)**: Mature persona consent banners and optional local-only content flagging (`explicit`, `violence`, `insult`) with zero cloud calls.
- **Local LLM Discovery & Streaming**: Auto-detects models from `/v1/models` and streams responses via SSE from `/v1/chat/completions`.
- **Session History & Export**: Persistent SQLite chat sessions with one-click Markdown export.

## Quick Start on Omarchy Linux

```bash
# Place in your ~/ai folder
cd ~/ai/omarchy-character-studio

# Start (auto-installs dependencies and builds on first run)
./start.sh
```

Then open `http://localhost:4177` in your browser and click **Local LLM** in the top-right to select your Ollama / `llama.cpp` / `omarchy-local-ai` endpoint and model.

### Optional Desktop Launcher

```bash
cp omarchy-character-studio.desktop ~/.local/share/applications/
```

## Remote Access (Cloudflare Tunnel + Access)

The server listens on `127.0.0.1` only by default, so the tunnel is the only way in from outside your machine. Set `HOST=0.0.0.0 ./start.sh` if you intentionally want LAN access.

1. **Protect the hostname first**: Cloudflare dashboard → Zero Trust → Access → Applications → Add → Self-hosted → your hostname (e.g. `characters.demiggwp.me`) → Allow policy with your email.
2. **Install cloudflared**: `sudo pacman -S cloudflared`
3. **Run the studio and the tunnel** (two terminals):
   ```bash
   ./start.sh
   ./tunnel.sh characters.demiggwp.me
   ```

`tunnel.sh` handles login, tunnel creation, DNS routing, and writes `~/.cloudflared/omarchy-studio.yml` (see `cloudflared.example.yml`).
