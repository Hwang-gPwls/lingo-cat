/**
 * Slack slash command handlers for /kaia commands
 */

import { Request, Response } from 'express';
import { Logger } from '../infra/metrics';
import { envConfig } from '../config/env';
import type { SlashCommandPayload, SlashCommandResponse, ClientName } from '../types/client-config';
import {
  writePinnedConfig,
  readPinnedConfig,
  resetChannelConfig,
  hasConfigPermission,
} from '../utils/slack-utils';
import { isValidClient, getAllowedClients } from '../config/client-keys';

/**
 * Format a Date object to YYYY-MM-DD HH:MM string
 */
const formatTimestamp = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day} ${hours}:${minutes}`;
};

/**
 * Handle /kaia set-client <client> command
 */
const handleSetClient = async (
  payload: SlashCommandPayload
): Promise<SlashCommandResponse> => {
  const { channel_id, user_id, text } = payload;
  
  // Parse command: text should be "set-client <CLIENT_NAME>"
  const parts = text.trim().split(/\s+/);
  
  if (parts.length < 2 || parts[0] !== 'set-client') {
    return {
      response_type: 'ephemeral',
      text: `❌ 잘못된 명령어 형식입니다. 사용법: \`/kaia set-client <사업처명>\`\n허용된 사업처: ${getAllowedClients().join(', ')}`,
    };
  }

  const clientName = parts[1].toUpperCase();

  // Validate client name
  if (!isValidClient(clientName)) {
    return {
      response_type: 'ephemeral',
      text: `❌ 알 수 없는 사업처명입니다.\n허용된 사업처: ${getAllowedClients().join(', ')}`,
    };
  }

  // Check permission (for now, all channel members can set config)
  const hasPermission = await hasConfigPermission(channel_id, user_id);
  if (!hasPermission) {
    return {
      response_type: 'ephemeral',
      text: '⚠️ 이 채널의 설정을 변경할 권한이 없습니다.',
    };
  }

  // Get current target languages from config
  const currentConfig = await readPinnedConfig(channel_id);
  const targets = currentConfig?.targets || envConfig.targetLangs;

  // Write pinned config
  const success = await writePinnedConfig(channel_id, clientName as ClientName, targets);

  if (!success) {
    return {
      response_type: 'ephemeral',
      text: '⚠️ 설정 저장 중 오류가 발생했습니다. Slack 권한(pins:read, pins:write)을 확인해주세요.\n\n권한 추가 방법:\n1. Slack App 설정 → OAuth & Permissions\n2. Bot Token Scopes에 `pins:read`와 `pins:write` 추가\n3. Reinstall to Workspace',
    };
  }

  const formattedDate = formatTimestamp(new Date());

  return {
    response_type: 'in_channel',
    text: `🐱 채널의 사업처가 *${clientName}* 으로 변경 되었습니다!\n변경일 : ${formattedDate}`,
  };
};

/**
 * Handle /kaia config show command
 */
const handleConfigShow = async (
  payload: SlashCommandPayload
): Promise<SlashCommandResponse> => {
  const { channel_id } = payload;

  const config = await readPinnedConfig(channel_id);

  if (!config) {
    return {
      response_type: 'ephemeral',
      text: `📋 *현재 채널 설정*\n\n🐱 사업처: *${envConfig.defaultClient}* (기본값)\n📝 번역 언어: ${envConfig.targetLangs.join(', ')}\n\n💡 설정하려면 \`/kaia set-client <사업처명>\`을 사용하세요.`,
    };
  }

  const formattedDate = formatTimestamp(new Date(config.updatedAt));

  return {
    response_type: 'ephemeral',
    text: `📋 *현재 채널 설정*\n\n🐱 사업처: *${config.client}*\n📝 번역 언어: ${config.targets.join(', ')}\n🕐 변경일: ${formattedDate}`,
  };
};

/**
 * Handle /kaia config reset command
 */
const handleConfigReset = async (
  payload: SlashCommandPayload
): Promise<SlashCommandResponse> => {
  const { channel_id, user_id } = payload;

  // Check permission
  const hasPermission = await hasConfigPermission(channel_id, user_id);
  if (!hasPermission) {
    return {
      response_type: 'ephemeral',
      text: '⚠️ 이 채널의 설정을 변경할 권한이 없습니다.',
    };
  }

  const success = await resetChannelConfig(channel_id);

  if (!success) {
    return {
      response_type: 'ephemeral',
      text: '⚠️ 설정 초기화 중 오류가 발생했습니다.',
    };
  }

  const formattedDate = formatTimestamp(new Date());

  return {
    response_type: 'in_channel',
    text: `🔄 채널 설정이 기본값으로 초기화되었습니다!\n\n🐱 사업처: *${envConfig.defaultClient}* (기본값)\n변경일: ${formattedDate}`,
  };
};

/**
 * Handle /kaia help command
 */
const handleHelp = (): SlashCommandResponse => {
  return {
    response_type: 'ephemeral',
    text: `🤖 *Kaia Bot 명령어 안내*

*채널 설정 명령어:*
• \`/kaia set-client <사업처명>\` - 채널의 사업처를 설정합니다
  예: \`/kaia set-client PIVO\`, \`/kaia set-client TOON\`

• \`/kaia config show\` - 현재 채널의 설정을 확인합니다

• \`/kaia config reset\` - 채널 설정을 기본값으로 초기화합니다

• \`/kaia help\` - 이 도움말을 표시합니다

*허용된 사업처:* ${getAllowedClients().join(', ')}

*기본 사업처:* ${envConfig.defaultClient}

*번역 기능:*
채널에 메시지를 입력하면 자동으로 번역됩니다.
• 한국어 → 일본어
• 일본어 → 한국어
• 영어 → 한국어`,
  };
};

/**
 * Send a delayed response to Slack using response_url
 */
const sendDelayedResponse = async (
  responseUrl: string,
  response: SlashCommandResponse
): Promise<void> => {
  try {
    const result = await fetch(responseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(response),
    });

    if (!result.ok) {
      throw new Error(`Failed to send delayed response: ${result.status}`);
    }
  } catch (error) {
    Logger.error('Failed to send delayed response to Slack', error as Error);
  }
};

/**
 * Main slash command handler
 */
export const handleSlashCommand = async (req: Request, res: Response): Promise<void> => {
  const payload: SlashCommandPayload = req.body;

  Logger.info('Received slash command', {
    command: payload.command,
    text: payload.text,
    channel: payload.channel_id,
    user: payload.user_id,
  });

  // Acknowledge immediately to avoid Slack's 3-second timeout
  res.status(200).send();

  // Process command asynchronously and send delayed response
  setImmediate(async () => {
    try {
      const text = payload.text.trim();
      let response: SlashCommandResponse;

      // Parse and route command
      if (text.startsWith('set-client')) {
        response = await handleSetClient(payload);
      } else if (text === 'config show' || text === 'show') {
        response = await handleConfigShow(payload);
      } else if (text === 'config reset' || text === 'reset') {
        response = await handleConfigReset(payload);
      } else if (text === 'help' || text === '') {
        response = handleHelp();
      } else {
        response = {
          response_type: 'ephemeral',
          text: `❌ 알 수 없는 명령어입니다: \`${text}\`\n도움말을 보려면 \`/kaia help\`를 입력하세요.`,
        };
      }

      // Send delayed response using response_url
      await sendDelayedResponse(payload.response_url, response);

      Logger.info('Slash command processed', {
        command: payload.command,
        text: payload.text,
        success: true,
      });
    } catch (error) {
      Logger.error('Slash command handler error', error as Error);

      // Send error message via response_url
      await sendDelayedResponse(payload.response_url, {
        response_type: 'ephemeral',
        text: '⚠️ 명령어 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.',
      });
    }
  });
};

