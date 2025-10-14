import { config } from 'dotenv';
import { join } from 'path';

// Load environment variables from root .env file
config({ path: join(process.cwd(), '../../.env') });

export interface EnvConfig {
  // Gemini API Configuration
  geminiApiKey: string;
  geminiKeyPivo: string;
  geminiKeyToon: string;
  geminiKeyDefault: string;

  // Client Configuration
  defaultClient: string;
  allowedClients: string[];

  // Slack Configuration
  slackBotToken: string;
  slackSigningSecret: string;
  
  // Translation Configuration
  targetLangs: string[];
  threadMode: boolean;
  modelName: string;
  genTimeoutMs: number;
  retryMax: number;
  
  // Server Configuration
  port: number;
  logLevel: string;
  maskTextInLogs: boolean;
}

const parseTargetLangs = (langsString: string): string[] => {
  return langsString.split(',').map(lang => lang.trim()).filter(lang => lang.length > 0);
};

const parseAllowedClients = (clientsString: string): string[] => {
  return clientsString.split(',').map(client => client.trim()).filter(client => client.length > 0);
};

const validateRequiredEnvVar = (name: string, value: string | undefined): string => {
  if (!value) {
    throw new Error(`Required environment variable ${name} is not set`);
  }
  return value;
};

const getEnvVar = (name: string, defaultValue: string): string => {
  return process.env[name] || defaultValue;
};

export const envConfig: EnvConfig = {
  // Legacy Gemini API Key (for backward compatibility)
  geminiApiKey: validateRequiredEnvVar('GEMINI_API_KEY', process.env.GEMINI_API_KEY),
  
  // Client-specific Gemini API Keys
  geminiKeyPivo: getEnvVar('GEMINI_KEY_PIVO', process.env.GEMINI_API_KEY || ''),
  geminiKeyToon: getEnvVar('GEMINI_KEY_TOON', process.env.GEMINI_API_KEY || ''),
  geminiKeyDefault: getEnvVar('GEMINI_KEY_DEFAULT', process.env.GEMINI_API_KEY || ''),
  
  // Client Configuration
  defaultClient: getEnvVar('DEFAULT_CLIENT', 'PIVO'),
  allowedClients: parseAllowedClients(getEnvVar('ALLOWED_CLIENTS', 'PIVO,TOON')),
  
  // Slack Configuration
  slackBotToken: validateRequiredEnvVar('SLACK_BOT_TOKEN', process.env.SLACK_BOT_TOKEN),
  slackSigningSecret: validateRequiredEnvVar('SLACK_SIGNING_SECRET', process.env.SLACK_SIGNING_SECRET),
  
  // Translation Configuration
  targetLangs: parseTargetLangs(process.env.TARGET_LANGS || 'ko,ja'),
  threadMode: process.env.THREAD_MODE !== 'false',
  modelName: process.env.MODEL_NAME || 'gemini-2.5-pro',
  genTimeoutMs: parseInt(process.env.GEN_TIMEOUT_MS || '8000', 10),
  retryMax: parseInt(process.env.RETRY_MAX || '2', 10),
  
  // Server Configuration
  port: parseInt(process.env.PORT || '3000', 10),
  logLevel: process.env.LOG_LEVEL || 'info',
  maskTextInLogs: process.env.MASK_TEXT_IN_LOGS === 'true'
};

export default envConfig;
