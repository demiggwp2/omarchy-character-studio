import React, { useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import type { StudioSettings } from '../../../shared/types';
import { discoverModels } from '../api';

interface SettingsModalProps {
  settings: StudioSettings;
  onClose: () => void;
  onSave: (patch: Partial<StudioSettings>) => Promise<void>;
}

const PRESETS = [
  { label: 'Ollama (Default)', url: 'http://localhost:11434/v1' },
  { label: 'llama.cpp / omarchy-local-ai', url: 'http://localhost:8080/v1' },
  { label: 'vLLM / LM Studio', url: 'http://localhost:1234/v1' },
];

export function SettingsModal({ settings, onClose, onSave }: SettingsModalProps) {
  const [llmBaseUrl, setLlmBaseUrl] = useState(settings.llmBaseUrl);
  const [llmApiKey, setLlmApiKey] = useState(settings.llmApiKey);
  const [model, setModel] = useState(settings.model);
  const [temperature, setTemperature] = useState(settings.temperature);
  const [maxTokens, setMaxTokens] = useState(settings.maxTokens);
  const [moderationEnabled, setModerationEnabled] = useState(settings.moderationEnabled);
  const [requireMatureConsent, setRequireMatureConsent] = useState(settings.requireMatureConsent);
  const [models, setModels] = useState<string[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleDiscover() {
    setDiscovering(true);
    setDiscoverError('');
    try {
      await onSave({ llmBaseUrl, llmApiKey });
      const res = await discoverModels();
      if (res.error) {
        setDiscoverError(res.error);
      } else {
        setModels(res.models);
        if (res.models.length > 0 && !res.models.includes(model)) {
          setModel(res.models[0]);
        }
      }
    } catch (err) {
      setDiscoverError((err as Error).message);
    } finally {
      setDiscovering(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        llmBaseUrl: llmBaseUrl.trim(),
        llmApiKey: llmApiKey.trim(),
        model: model.trim(),
        temperature: Number(temperature),
        maxTokens: Number(maxTokens),
        moderationEnabled,
        requireMatureConsent,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-xl border border-zinc-800 bg-[#111419] p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between border-b border-zinc-800 pb-3">
          <h2 className="text-lg font-semibold text-zinc-100">Local LLM &amp; Boundary Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-400">Quick Local Presets</label>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.url}
                  type="button"
                  onClick={() => setLlmBaseUrl(p.url)}
                  className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 hover:border-emerald-500/60 hover:text-emerald-300"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-400">OpenAI-Compatible Base URL</label>
            <input
              value={llmBaseUrl}
              onChange={(e) => setLlmBaseUrl(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-zinc-400">Active Model</label>
              <button
                type="button"
                onClick={handleDiscover}
                disabled={discovering}
                className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${discovering ? 'animate-spin' : ''}`} />
                Detect Local Models
              </button>
            </div>
            {models.length > 0 ? (
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
              >
                {models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="e.g. llama3.2, qwen2.5:14b"
                className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
              />
            )}
            {discoverError && <p className="mt-1 text-xs text-amber-400">{discoverError}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">
                Temperature ({temperature})
              </label>
              <input
                type="range"
                min="0"
                max="1.5"
                step="0.05"
                value={temperature}
                onChange={(e) => setTemperature(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">Max Tokens</label>
              <input
                type="number"
                min="128"
                max="8192"
                step="128"
                value={maxTokens}
                onChange={(e) => setMaxTokens(Number(e.target.value))}
                className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-1.5 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-400">API Key (Optional for local)</label>
            <input
              type="password"
              value={llmApiKey}
              onChange={(e) => setLlmApiKey(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="space-y-2 rounded-lg border border-zinc-800 bg-[#0b0d10] p-3">
            <label className="flex items-center justify-between text-xs text-zinc-300">
              <span>Local Content-Flagging Layer (RQ3)</span>
              <input
                type="checkbox"
                checked={moderationEnabled}
                onChange={(e) => setModerationEnabled(e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-zinc-300">
              <span>Show Boundary Banner on Mature Personas</span>
              <input
                type="checkbox"
                checked={requireMatureConsent}
                onChange={(e) => setRequireMatureConsent(e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 border-t border-zinc-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
