/**
 * Slack utility functions for channel configuration management
 */

import { WebClient } from '@slack/web-api';
import { envConfig } from '../config/env';
import { Logger } from '../infra/metrics';
import type { PinnedConfigData, ClientName } from '../types/client-config';

// Initialize Slack Web API client
const slackClient = new WebClient(envConfig.slackBotToken);

const CONFIG_MESSAGE_PREFIX = '[Kaia Config]';

// Valid client names for validation
const VALID_CLIENT_NAMES = new Set<string>(['PIVO', 'TOON']);

/**
 * Type guard to validate if a string is a valid ClientName
 */
const isValidClientName = (value: string): value is ClientName => {
  return VALID_CLIENT_NAMES.has(value);
};

/**
 * Parse pinned configuration message
 */
const parseConfigMessage = (text: string): PinnedConfigData | null => {
  try {
    if (!text.includes(CONFIG_MESSAGE_PREFIX)) {
      return null;
    }

    const lines = text.split('\n');
    const config: Partial<PinnedConfigData> = {};

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('client=')) {
        const clientValue = trimmed.replace('client=', '').trim();
        if (isValidClientName(clientValue)) {
          config.client = clientValue;
        } else {
          Logger.warn('Invalid client name in pinned config', { 
            clientValue, 
            validClients: Array.from(VALID_CLIENT_NAMES) 
          });
          return null; // Invalid client name, reject the entire config
        }
      } else if (trimmed.startsWith('targets=')) {
        config.targets = trimmed
          .replace('targets=', '')
          .split(',')
          .map(t => t.trim())
          .filter(t => t.length > 0);
      } else if (trimmed.startsWith('updatedAt=')) {
        config.updatedAt = trimmed.replace('updatedAt=', '').trim();
      }
    }

    if (!config.client || !config.updatedAt) {
      return null;
    }

    return {
      client: config.client,
      targets: config.targets || [],
      updatedAt: config.updatedAt,
    };
  } catch (error) {
    Logger.error('Failed to parse config message', error as Error, { text });
    return null;
  }
};

/**
 * Read pinned configuration from channel
 */
export const readPinnedConfig = async (channelId: string): Promise<PinnedConfigData | null> => {
  try {
    Logger.debug('Reading pinned config', { channelId });

    const result = await slackClient.pins.list({
      channel: channelId,
    });

    if (!result.items || result.items.length === 0) {
      Logger.debug('No pinned messages found', { channelId });
      return null;
    }

    // Find Kaia Config message
    for (const item of result.items) {
      const message = item as any;
      if (message.message && 'text' in message.message && message.message.text) {
        const config = parseConfigMessage(message.message.text);
        if (config) {
          Logger.debug('Found pinned config', { channelId, config });
          return config;
        }
      }
    }

    Logger.debug('No Kaia Config found in pinned messages', { channelId });
    return null;
  } catch (error) {
    Logger.error('Failed to read pinned config', error as Error, { channelId });
    return null;
  }
};

/**
 * Format configuration message
 */
const formatConfigMessage = (client: ClientName, targets: string[]): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  
  const formattedDate = `${year}-${month}-${day} ${hours}:${minutes}`;
  
  return `${CONFIG_MESSAGE_PREFIX}
🐱 채널의 사업처가 *${client}* 으로 변경 되었습니다!
변경일 : ${formattedDate}

_내부 설정 정보:_
• client=${client}
• targets=${targets.join(', ')}
• updatedAt=${now.toISOString()}`;
};

/**
 * Write pinned configuration to channel
 */
export const writePinnedConfig = async (
  channelId: string,
  client: ClientName,
  targets: string[]
): Promise<boolean> => {
  try {
    Logger.debug('Writing pinned config', { channelId, client, targets });

    // First, remove existing Kaia Config pin if exists
    await removeExistingConfigPin(channelId);

    // Post new config message
    const message = formatConfigMessage(client, targets);
    const postResult = await slackClient.chat.postMessage({
      channel: channelId,
      text: message,
    });

    if (!postResult.ok || !postResult.ts) {
      Logger.error('Failed to post config message', new Error('Slack API returned not ok'), {
        channelId,
        result: postResult,
      });
      return false;
    }

    // Pin the message
    const pinResult = await slackClient.pins.add({
      channel: channelId,
      timestamp: postResult.ts,
    });

    if (!pinResult.ok) {
      Logger.error('Failed to pin config message', new Error('Slack API returned not ok'), {
        channelId,
        ts: postResult.ts,
        result: pinResult,
      });
      return false;
    }

    Logger.info('Pinned config updated successfully', { channelId, client, targets });
    return true;
  } catch (error) {
    Logger.error('Failed to write pinned config', error as Error, { channelId, client });
    return false;
  }
};

/**
 * Remove existing Kaia Config pin from channel
 */
const removeExistingConfigPin = async (channelId: string): Promise<void> => {
  try {
    const result = await slackClient.pins.list({
      channel: channelId,
    });

    if (!result.items || result.items.length === 0) {
      return;
    }

    // Find and remove Kaia Config message
    for (const item of result.items) {
      const message = item as any;
      if (message.message && 'text' in message.message && message.message.text) {
        if (message.message.text.includes(CONFIG_MESSAGE_PREFIX)) {
          const ts = 'ts' in message.message ? message.message.ts : undefined;
          if (ts) {
            await slackClient.pins.remove({
              channel: channelId,
              timestamp: ts as string,
            });
            Logger.debug('Removed old config pin', { channelId, ts });
          }
        }
      }
    }
  } catch (error) {
    Logger.warn('Failed to remove existing config pin', { error, channelId });
    // Don't throw - this is not critical
  }
};

/**
 * Reset channel configuration (remove pin)
 */
export const resetChannelConfig = async (channelId: string): Promise<boolean> => {
  try {
    Logger.debug('Resetting channel config', { channelId });
    await removeExistingConfigPin(channelId);
    Logger.info('Channel config reset successfully', { channelId });
    return true;
  } catch (error) {
    Logger.error('Failed to reset channel config', error as Error, { channelId });
    return false;
  }
};

/**
 * Get client name for channel (with fallback to default)
 */
export const getClientForChannel = async (channelId: string): Promise<ClientName> => {
  try {
    const config = await readPinnedConfig(channelId);
    if (config && config.client) {
      return config.client;
    }
    return envConfig.defaultClient as ClientName;
  } catch (error) {
    Logger.error('Failed to get client for channel', error as Error, { channelId });
    return envConfig.defaultClient as ClientName;
  }
};

/**
 * Check if user has permission to modify channel config
 * For now, we'll allow all users. In production, you might want to check for admin/owner roles.
 */
export const hasConfigPermission = async (channelId: string, userId: string): Promise<boolean> => {
  try {
    // Simplified: Allow all users in the channel to modify config
    // If conversations.members scope is not available, we assume the user has permission
    // since they were able to invoke the slash command in the channel
    return true;
  } catch (error) {
    Logger.error('Failed to check config permission', error as Error, { channelId, userId });
    return true; // Allow by default if check fails
  }
};

