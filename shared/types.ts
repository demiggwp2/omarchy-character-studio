export type BotMode = 'character' | 'story' | 'image_prompt' | 'custom_agent';
export type ContentRating = 'sfw' | 'mature';

export interface Character {
  id: string;
  name: string;
  mode: BotMode;
  tagline: string;
  system_prompt: string;
  greeting: string;
  identity_role: string;
  personality_traits: string[];
  suggested_activities: string[];
  avatar_url: string;
  content_rating: ContentRating;
  tags: string[];
  created_at: string;
}

export interface ChatSession {
  id: string;
  character_id: string;
  title: string;
  is_shared: boolean;
  created_at: string;
  updated_at: string;
}

export interface ModerationFlag {
  category: 'explicit' | 'violence' | 'insult';
  matched: string[];
}

export interface MediaAttachment {
  url: string;
  mimeType: string;
  name: string;
  kind: 'image' | 'video';
}

export interface ChatMessage {
  id: string;
  session_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  attachments: MediaAttachment[];
  moderation_flags: ModerationFlag[];
  created_at: string;
}

export interface StudioSettings {
  llmBaseUrl: string;
  llmApiKey: string;
  model: string;
  temperature: number;
  maxTokens: number;
  moderationEnabled: boolean;
  requireMatureConsent: boolean;
}
