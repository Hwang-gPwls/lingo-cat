import express, { Express, Request, Response } from 'express';
import bodyParser from 'body-parser';
import { Logger } from './infra/metrics';
import { verifySlackSignature, captureRawBody, SlackRequest } from './middlewares/slack-verification';
import { handleSlackEvents } from './handlers/slack-events';
import { handleSlashCommand } from './handlers/slash-commands';

/**
 * Create and configure Express server
 */
export const createExpressServer = (): Express => {
  const app = express();

  // Health check endpoint (no authentication required)
  app.get('/healthz', (req: Request, res: Response) => {
    res.status(200).json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
    });
  });

  // Readiness endpoint
  app.get('/readiness', (req: Request, res: Response) => {
    // For now, readiness equals health. Extend with deeper checks if needed.
    res.status(200).json({ status: 'ready' });
  });

  // Liveness endpoint
  app.get('/liveness', (req: Request, res: Response) => {
    res.status(200).json({ status: 'alive' });
  });

  // Metrics endpoint (optional)
  app.get('/metrics', (req: Request, res: Response) => {
    // TODO: Implement Prometheus metrics if needed
    res.status(200).send('# Metrics endpoint\n');
  });

  // Slack events endpoint with raw body capture for signature verification
  app.post(
    '/slack/events',
    bodyParser.raw({
      type: 'application/json',
      verify: captureRawBody as any,
    }),
    (req: SlackRequest, res: Response, next) => {
      // Parse the raw body to JSON after capturing it
      try {
        req.body = JSON.parse(req.rawBody || '{}');
        next();
      } catch (error) {
        Logger.error('Failed to parse request body', error as Error);
        res.status(400).json({ error: 'Invalid JSON' });
      }
    },
    verifySlackSignature,
    handleSlackEvents
  );

  // Slack slash command endpoint
  app.post(
    '/slack/commands',
    bodyParser.urlencoded({
      extended: true,
      verify: captureRawBody as any,
    }),
    verifySlackSignature,
    handleSlashCommand
  );

  // 404 handler
  app.use((req: Request, res: Response) => {
    res.status(404).json({ error: 'Not Found' });
  });

  // Error handler
  app.use((err: Error, req: Request, res: Response, next: any) => {
    Logger.error('Express error handler', err);
    res.status(500).json({ error: 'Internal Server Error' });
  });

  Logger.info('Express server configured', {
    endpoints: ['/healthz', '/metrics', '/slack/events', '/slack/commands'],
  });

  return app;
};

/**
 * Start the Express server
 */
export const startExpressServer = (app: Express, port: number): any => {
  const server = app.listen(port, () => {
    Logger.info('Express server started', {
      port,
      pid: process.pid,
      nodeVersion: process.version,
    });
  });

  return server;
};