import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { envConfig } from '../config/env';
import { Logger } from '../infra/metrics';

export interface SlackRequest extends Request {
  rawBody?: string;
  slackSignature?: string;
  slackTimestamp?: string;
  slackRequestId?: string;
}

/**
 * Verify Slack request signature using HMAC-SHA256
 */
export const verifySlackSignature = (
  req: SlackRequest,
  res: Response,
  next: NextFunction
): void => {
  // Skip signature verification for URL verification challenge
  if (req.body && req.body.type === 'url_verification') {
    Logger.debug('Skipping signature verification for url_verification challenge');
    next();
    return;
  }

  const slackSignature = req.headers['x-slack-signature'] as string;
  const slackTimestamp = req.headers['x-slack-request-timestamp'] as string;
  const slackRequestId = req.headers['x-slack-retry-num'] as string;

  // Store headers for later use
  req.slackSignature = slackSignature;
  req.slackTimestamp = slackTimestamp;
  req.slackRequestId = slackRequestId;

  // Check required headers
  if (!slackSignature || !slackTimestamp) {
    Logger.warn('Missing Slack signature headers', {
      hasSignature: !!slackSignature,
      hasTimestamp: !!slackTimestamp,
    });
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  // Check timestamp (5 minute window)
  const currentTime = Math.floor(Date.now() / 1000);
  const requestTime = parseInt(slackTimestamp, 10);

  if (Math.abs(currentTime - requestTime) > 300) {
    Logger.warn('Slack request timestamp outside acceptable window', {
      currentTime,
      requestTime,
      difference: Math.abs(currentTime - requestTime),
    });
    res.status(401).json({ error: 'Request timestamp expired' });
    return;
  }

  // Verify signature
  const sigBaseString = `v0:${slackTimestamp}:${req.rawBody}`;
  const mySignature = 'v0=' + crypto
    .createHmac('sha256', envConfig.slackSigningSecret)
    .update(sigBaseString, 'utf8')
    .digest('hex');

  const isValid = crypto.timingSafeEqual(
    Buffer.from(mySignature, 'utf8'),
    Buffer.from(slackSignature, 'utf8')
  );

  if (!isValid) {
    Logger.warn('Invalid Slack signature', {
      expected: mySignature.substring(0, 10) + '...',
      received: slackSignature.substring(0, 10) + '...',
    });
    res.status(401).json({ error: 'Invalid signature' });
    return;
  }

  Logger.debug('Slack signature verified successfully');
  next();
};

/**
 * Middleware to capture raw body for signature verification
 */
export const captureRawBody = (
  req: SlackRequest,
  res: Response,
  buf: Buffer,
  encoding: BufferEncoding
): void => {
  if (buf && buf.length) {
    req.rawBody = buf.toString(encoding || 'utf8');
  }
};