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
