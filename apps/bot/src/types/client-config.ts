/**
 * Types for client configuration management
 */

export type ClientName = 'PIVO' | 'TOON';

export interface ChannelConfig {
  client: ClientName;
  targets?: string[];
  updatedAt: string;
}

export interface PinnedConfigData {
  client: ClientName;
  targets: string[];
  updatedAt: string;
}

export interface SlashCommandPayload {
  token: string;
  team_id: string;
  team_domain: string;
  channel_id: string;
  channel_name: string;
  user_id: string;
  user_name: string;
  command: string;
  text: string;
  api_app_id: string;
  response_url: string;
  trigger_id: string;
}

export interface SlashCommandResponse {
  response_type?: 'in_channel' | 'ephemeral';
  text: string;
  blocks?: any[];
}

