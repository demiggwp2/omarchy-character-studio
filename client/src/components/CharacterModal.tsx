import React, { useState } from 'react';
import { Upload, X } from 'lucide-react';
import type { BotMode, Character, ContentRating } from '../../../shared/types';
import { uploadAvatar } from '../api';

interface CharacterModalProps {
  initial?: Character | null;
  onClose: () => void;
  onSave: (data: Omit<Character, 'id' | 'created_at'>) => Promise<void>;
}

const MODES: { value: BotMode; label: string }[] = [
  { value: 'character', label: 'AI Character (Roleplay)' },
  { value: 'story', label: 'Story Generator' },
  { value: 'image_prompt', label: 'Image Prompt Director' },
  { value: 'custom_agent', label: 'Custom System Agent' },
];

export function CharacterModal({ initial, onClose, onSave }: CharacterModalProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [mode, setMode] = useState<BotMode>(initial?.mode ?? 'character');
  const [tagline, setTagline] = useState(initial?.tagline ?? '');
  const [identityRole, setIdentityRole] = useState(initial?.identity_role ?? '');
  const [systemPrompt, setSystemPrompt] = useState(initial?.system_prompt ?? '');
  const [greeting, setGreeting] = useState(initial?.greeting ?? '');
  const [traitsText, setTraitsText] = useState((initial?.personality_traits ?? []).join(', '));
  const [activitiesText, setActivitiesText] = useState((initial?.suggested_activities ?? []).join('\n'));
  const [tagsText, setTagsText] = useState((initial?.tags ?? []).join(', '));
  const [contentRating, setContentRating] = useState<ContentRating>(initial?.content_rating ?? 'sfw');
  const [avatarUrl, setAvatarUrl] = useState(initial?.avatar_url ?? '');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadAvatar(file);
      setAvatarUrl(url);
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !systemPrompt.trim()) return;
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        mode,
        tagline: tagline.trim(),
        identity_role: identityRole.trim(),
        system_prompt: systemPrompt.trim(),
        greeting: greeting.trim(),
        personality_traits: traitsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        suggested_activities: activitiesText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        tags: tagsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        content_rating: contentRating,
        avatar_url: avatarUrl,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-zinc-800 bg-[#111419] p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between border-b border-zinc-800 pb-3">
          <h2 className="text-lg font-semibold text-zinc-100">
            {initial ? `Edit ${initial.name}` : 'Create New Persona'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">Name *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Lyra of the Glass Spire"
                className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">Functional Mode (RQ1)</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as BotMode)}
                className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              >
                {MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">Identity / Role (RQ2)</label>
              <input
                value={identityRole}
                onChange={(e) => setIdentityRole(e.target.value)}
                placeholder="e.g. Arcane Archivist & Companion"
                className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">Content Rating</label>
              <select
                value={contentRating}
                onChange={(e) => setContentRating(e.target.value as ContentRating)}
                className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="sfw">SFW (Standard)</option>
                <option value="mature">Mature (Boundary Banner)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-400">Tagline</label>
            <input
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Short one-line pitch shown in the gallery"
              className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-400">System Prompt *</label>
            <textarea
              required
              rows={4}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Define how the persona behaves, speaks, and interacts..."
              className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-400">First Greeting Message</label>
            <textarea
              rows={2}
              value={greeting}
              onChange={(e) => setGreeting(e.target.value)}
              placeholder="Opening line sent when a new session starts..."
              className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">
                Personality Traits (comma-separated)
              </label>
              <input
                value={traitsText}
                onChange={(e) => setTraitsText(e.target.value)}
                placeholder="Witty, Warm, Theatrical"
                className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">Tags (comma-separated)</label>
              <input
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="fantasy, roleplay, local-ai"
                className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-400">
              Suggested Starter Activities (one per line)
            </label>
            <textarea
              rows={3}
              value={activitiesText}
              onChange={(e) => setActivitiesText(e.target.value)}
              placeholder={"Explore the Glass Spire\nDecode an ancient map"}
              className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-4">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800">
              <Upload className="h-4 w-4 text-emerald-400" />
              {uploading ? 'Uploading...' : 'Upload Avatar'}
              <input type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
            </label>
            {avatarUrl && (
              <div className="flex items-center gap-2">
                <img src={avatarUrl} alt="Avatar preview" className="h-9 w-9 rounded-lg object-cover" />
                <button
                  type="button"
                  onClick={() => setAvatarUrl('')}
                  className="text-xs text-zinc-400 hover:text-red-400"
                >
                  Remove
                </button>
              </div>
            )}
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
              {saving ? 'Saving...' : initial ? 'Save Changes' : 'Create Persona'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
