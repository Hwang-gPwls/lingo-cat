import { Request, Response } from 'express';
import { WebClient } from '@slack/web-api';
import { envConfig } from '../config/env';
import { Logger, createTimer, recordTranslationSuccess, recordTranslationFailure } from '../infra/metrics';
import { langChainTranslationService } from '../translator/langchain-service';
import { formatTranslationResults } from '../translator/translate';
import { splitLongMessage } from '../utils/text';
import { shouldProcessMessage, markMessageProcessed } from '../middlewares/deduplication';

// Initialize Slack Web API client
const slackClient = new WebClient(envConfig.slackBotToken);

// Store processed event IDs (simple in-memory cache, can be replaced with Redis)
const processedEvents = new Map<string, number>();
const EVENT_CACHE_TTL = 10 * 60 * 1000; // 10 minutes

/**
 * Clean up old events from cache
 */
const cleanupEventCache = (): void => {
  const now = Date.now();
  for (const [eventId, timestamp] of processedEvents.entries()) {
    if (now - timestamp > EVENT_CACHE_TTL) {
      processedEvents.delete(eventId);
    }
  }
};

// Run cleanup every minute
setInterval(cleanupEventCache, 60 * 1000);

/**
 * Check if an event has already been processed
 */
const isEventProcessed = (eventId: string): boolean => {
  if (processedEvents.has(eventId)) {
    return true;
  }
  processedEvents.set(eventId, Date.now());
  return false;
};

/**
 * Handle URL verification challenge
 */
const handleUrlVerification = (req: Request, res: Response): void => {
  const body = req.body;
  if (body.type === 'url_verification' && body.challenge) {
    Logger.info('Handling URL verification challenge');
    res.status(200).send(body.challenge);
  } else {
    res.status(400).json({ error: 'Invalid verification request' });
  }
};

/**
 * Process message event asynchronously
 */
const processMessageEvent = async (event: any): Promise<void> => {
  const timer = createTimer();

  try {
    // Log message structure for debugging (especially for messages with files)
    if (event.files && event.files.length > 0) {
      Logger.debug('Message with files detected', {
        channel: event.channel,
        ts: event.ts,
        hasText: !!event.text,
        textLength: event.text?.length || 0,
        fileCount: event.files.length,
        textPreview: event.text?.substring(0, 100),
      });
    }

    // Check if message should be processed
    const processResult = shouldProcessMessage(event);

    if (!processResult.shouldProcess) {
      Logger.debug('Skipping message', {
        reason: processResult.reason,
        channel: processResult.channelId,
        ts: processResult.messageTs,
        hasFiles: !!(event.files && event.files.length > 0),
      });
      return;
    }

    // Mark as processed early to prevent race conditions
    markMessageProcessed(processResult.channelId, processResult.messageTs);

    // Detect language
    Logger.debug('Starting language detection', { text: event.text?.substring(0, 50) });
    const sourceLang = await langChainTranslationService.detectLanguage(event.text);

    if (sourceLang === 'und') {
      Logger.warn('Language detection failed', {
        channel: event.channel,
        ts: event.ts,
        text: event.text?.substring(0, 100),
      });
      return;
    }

    Logger.info('Language detected', {
      channel: event.channel,
      ts: event.ts,
      detectedLang: sourceLang,
    });

    // For mixed language messages, unify to the dominant language and translate to other languages
    // Step 1: Unify the text to the dominant (detected) language
    Logger.debug('Unifying mixed language text', {
      sourceLang,
      text: event.text?.substring(0, 100),
    });

    const unifiedResult = await langChainTranslationService.translateText(
      event.text,
      sourceLang, // Unify to the detected dominant language
      sourceLang
    );

    const textToTranslate = unifiedResult.success && unifiedResult.translatedText 
      ? unifiedResult.translatedText 
      : event.text;

    // Step 2: Filter target languages based on source language
    let targetLangs: string[] = [];
    if (sourceLang === 'ko') {
      targetLangs = ['ja'];
    } else if (sourceLang === 'ja') {
      targetLangs = ['ko'];
    } else if (sourceLang === 'en') {
      targetLangs = ['ko'];
    } else {
      targetLangs = [];
    }

    if (targetLangs.length === 0) {
      Logger.debug('No target languages after filtering', {
        sourceLang,
        originalTargets: envConfig.targetLangs,
      });
      return;
    }

    // Step 3: Translate unified text to target languages
    Logger.debug('Starting translation', {
      sourceLang,
      targetLangs,
      targetCount: targetLangs.length,
      isUnified: unifiedResult.success,
    });

    const translationResults = await langChainTranslationService.translateToMultiple(
      textToTranslate,
      targetLangs,
      sourceLang
    );

    // Format results for Slack
    const formattedMessage = formatTranslationResults(sourceLang, targetLangs, translationResults);

    // Split message if too long
    const messageParts = splitLongMessage(formattedMessage);

    // Post translation as thread reply
    for (let i = 0; i < messageParts.length; i++) {
      await slackClient.chat.postMessage({
        channel: event.channel,
        text: messageParts[i],
        thread_ts: envConfig.threadMode ? event.ts : undefined,
      });
    }

    // Record metrics
    const latencyMs = timer.stop();
    const successfulTranslations = translationResults.filter(r => r.success).length;
    const failedTranslations = translationResults.filter(r => !r.success).length;

    recordTranslationSuccess(
      'workspace',
      event.channel,
      event.ts,
      sourceLang,
      targetLangs,
      latencyMs,
      successfulTranslations,
      failedTranslations
    );

    Logger.info('Translation completed', {
      channel: event.channel,
      ts: event.ts,
      sourceLang,
      targetLangs,
      successfulTranslations,
      failedTranslations,
      latencyMs,
    });
  } catch (error) {
    const latencyMs = timer.stop();

    Logger.error('Message processing failed', error as Error, {
      channel: event.channel,
      ts: event.ts,
      latencyMs,
    });

    recordTranslationFailure(
      'workspace',
      event.channel,
      event.ts,
      'unknown',
      envConfig.targetLangs,
      latencyMs,
      'processing_error'
    );
  }
};

/**
 * Process app mention event asynchronously
 */
const processAppMentionEvent = async (event: any): Promise<void> => {
  const timer = createTimer();

  try {
    Logger.debug('Received app mention', {
      channel: event.channel,
      ts: event.ts,
      user: event.user,
      text: event.text?.substring(0, 100),
    });

    // Extract text to translate (remove mention part)
    const textToTranslate = event.text.replace(/<@\w+>/, '').trim();

    if (!textToTranslate) {
      await slackClient.chat.postMessage({
        channel: event.channel,
        text: 'Please provide text to translate after mentioning me!',
        thread_ts: event.ts,
      });
      return;
    }

    // Detect and translate
    const sourceLang = await langChainTranslationService.detectLanguage(textToTranslate);

    if (sourceLang === 'und') {
      await slackClient.chat.postMessage({
        channel: event.channel,
        text: "Sorry, I couldn't detect the language of your text.",
        thread_ts: event.ts,
      });
      return;
    }

    // Unify mixed language text to dominant language first
    const unifiedResult = await langChainTranslationService.translateText(
      textToTranslate,
      sourceLang,
      sourceLang
    );

    const unifiedText = unifiedResult.success && unifiedResult.translatedText 
      ? unifiedResult.translatedText 
      : textToTranslate;

    let filteredTargets: string[] = [];
    if (sourceLang === 'ko') {
      filteredTargets = ['ja'];
    } else if (sourceLang === 'ja') {
      filteredTargets = ['ko'];
    } else if (sourceLang === 'en') {
      filteredTargets = ['ko'];
    } else {
      filteredTargets = [];
    }

    if (filteredTargets.length === 0) {
      const message = `Language '${sourceLang}' is not supported for translation.\n\nSupported translations:\n• Korean ↔ Japanese\n• English → Korean`;
      await slackClient.chat.postMessage({
        channel: event.channel,
        text: message,
        thread_ts: event.ts,
      });
      return;
    }

    const translationResults = await langChainTranslationService.translateToMultiple(
      unifiedText,
      filteredTargets,
      sourceLang
    );

    const formattedMessage = formatTranslationResults(sourceLang, filteredTargets, translationResults);
    const messageParts = splitLongMessage(formattedMessage);

    // Always reply in thread for mentions
    for (const part of messageParts) {
      await slackClient.chat.postMessage({
        channel: event.channel,
        text: part,
        thread_ts: event.ts,
      });
    }

    // Record metrics
    const latencyMs = timer.stop();
    const successfulTranslations = translationResults.filter(r => r.success).length;
    const failedTranslations = translationResults.filter(r => !r.success).length;

    recordTranslationSuccess(
      'workspace',
      event.channel,
      event.ts,
      sourceLang,
      filteredTargets,
      latencyMs,
      successfulTranslations,
      failedTranslations
    );

    Logger.info('Mention translation completed', {
      channel: event.channel,
      ts: event.ts,
      sourceLang,
      targetLangs: filteredTargets,
      successfulTranslations,
      failedTranslations,
      latencyMs,
    });
  } catch (error) {
    const latencyMs = timer.stop();

    Logger.error('Mention processing failed', error as Error, {
      channel: event.channel,
      ts: event.ts,
      latencyMs,
    });

    try {
      await slackClient.chat.postMessage({
        channel: event.channel,
        text: 'Sorry, I encountered an error while processing your request. Please try again.',
        thread_ts: event.ts,
      });
    } catch (replyError) {
      Logger.error('Failed to send error reply', replyError as Error);
    }
  }
};

/**
 * Main Slack events handler
 */
export const handleSlackEvents = async (req: Request, res: Response): Promise<void> => {
  try {
    const body = req.body;

    // Handle URL verification
    if (body.type === 'url_verification') {
      handleUrlVerification(req, res);
      return;
    }

    // Handle event callback
    if (body.type === 'event_callback') {
      const event = body.event;

      // Check for duplicate events
      if (event.event_id && isEventProcessed(event.event_id)) {
        Logger.debug('Duplicate event detected, skipping', {
          eventId: event.event_id,
          type: event.type,
        });
        res.status(200).json({ ok: true });
        return;
      }

      // Send immediate ack response
      res.status(200).json({ ok: true });

      // Process event asynchronously based on type
      // Allow messages without subtype or with file_share subtype
      const isRegularMessage = event.type === 'message' && (!event.subtype || event.subtype === 'file_share');
      
      if (isRegularMessage) {
        processMessageEvent(event).catch(error => {
          Logger.error('Failed to process message event', error as Error);
        });
      } else if (event.type === 'app_mention') {
        processAppMentionEvent(event).catch(error => {
          Logger.error('Failed to process app mention event', error as Error);
        });
      } else {
        Logger.debug('Unhandled event type', {
          type: event.type,
          subtype: event.subtype,
        });
      }
    } else {
      Logger.warn('Unknown event type', { type: body.type });
      res.status(400).json({ error: 'Unknown event type' });
    }
  } catch (error) {
    Logger.error('Slack events handler error', error as Error);
    res.status(500).json({ error: 'Internal server error' });
  }
};