import { Express } from 'express';
import { createExpressServer } from './server';
import { envConfig } from './config/env';
import { Logger } from './infra/metrics';

/**
 * Create Express application with all configurations
 */
export const createApp = (): Express => {
  // Create and configure Express server
  const app = createExpressServer();

  // Log configuration
  Logger.info('Application configured', {
    targetLangs: envConfig.targetLangs,
    threadMode: envConfig.threadMode,
    modelName: envConfig.modelName,
    port: envConfig.port,
  });

  return app;
};