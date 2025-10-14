/**
 * Client API key management
 */

import { envConfig } from './env';
import { Logger } from '../infra/metrics';
import type { ClientName } from '../types/client-config';
import { getClientForChannel } from '../utils/slack-utils';

/**
 * Get Gemini API key for a specific client
 */
export const getGeminiKeyForClient = (client: ClientName): string => {
  const keyMap: Record<ClientName, string> = {
    PIVO: envConfig.geminiKeyPivo,
    TOON: envConfig.geminiKeyToon,
  };

  const key = keyMap[client];
  
  if (!key) {
    Logger.warn('No API key found for client, using default', { client });
    return envConfig.geminiKeyDefault;
  }

  return key;
};

/**
 * Get Gemini API key for a channel (based on channel's client configuration)
 */
export const getGeminiKeyForChannel = async (channelId: string): Promise<string> => {
  try {
    const client = await getClientForChannel(channelId);
    const key = getGeminiKeyForClient(client);
    
    Logger.debug('Retrieved API key for channel', { 
      channelId, 
      client,
      hasKey: !!key 
    });
    
    return key;
  } catch (error) {
    Logger.error('Failed to get API key for channel, using default', error as Error, { channelId });
    return envConfig.geminiKeyDefault;
  }
};

/**
 * Validate if a client name is allowed
 */
export const isValidClient = (client: string): client is ClientName => {
  return envConfig.allowedClients.includes(client);
};

/**
 * Get allowed clients list
 */
export const getAllowedClients = (): string[] => {
  return envConfig.allowedClients;
};

