import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { envConfig } from '../config/env';
import type { TranslationResult } from './translate';

/**
 * LangChain-based translation service
 * Provides retry logic, prompt management, and observability
 */
export class LangChainTranslationService {
  private model: ChatGoogleGenerativeAI;

  constructor() {
    this.model = new ChatGoogleGenerativeAI({
      modelName: envConfig.modelName,
      apiKey: envConfig.geminiApiKey,
      maxRetries: envConfig.retryMax,
    });
  }

  /**
   * Detect language using LangChain
   */
  async detectLanguage(text: string): Promise<string> {
    try {
      const prompt = `Detect the PRIMARY language of the following text and return ONLY the ISO-639-1 language code (e.g., 'en', 'ko', 'ja').

IMPORTANT RULES:
1. If the text contains MULTIPLE languages, return the code for the FIRST or MOST DOMINANT language
2. For example, if text starts with Korean and then has Japanese, return 'ko'
3. If the text has mixed languages but one is clearly dominant (more characters), return that language
4. ONLY return 'und' if the text is completely unreadable or has no recognizable language

Text: "${text.substring(0, 500)}"

Language code:`;

      const result = await this.model.invoke(prompt);
      const detectedLang = result.content?.toString().trim().toLowerCase() || 'und';
      
      // Validate that the response is a supported language code
      const validLangCodes = [
        'en', 'ko', 'ja', 'und'
      ];
      
      if (validLangCodes.includes(detectedLang)) {
        return detectedLang;
      }
      
      console.warn(`Invalid language code detected: ${detectedLang}. Defaulting to 'und'`);
      return 'und';
      
    } catch (error) {
      console.error('Language detection failed:', error);
      return 'und';
    }
  }

  /**
   * Translate text using LangChain (for mixed language texts)
   * This handles texts where minority language parts need to be translated to the dominant language
   */
  async translateText(text: string, targetLang: string, sourceLang?: string): Promise<TranslationResult> {
    try {
      const sourceInfo = sourceLang ? `from ${sourceLang}` : '';
      const prompt = `You are a professional translator. Translate the following text ${sourceInfo} to ${targetLang}.

CRITICAL REQUIREMENTS:
1. This text contains MIXED LANGUAGES. Only translate the MINORITY language parts to ${targetLang}.
2. Keep the parts that are already in ${targetLang} UNCHANGED.
3. The goal is to unify the ENTIRE text into ${targetLang}, so only non-${targetLang} words/phrases should be translated.
4. If translating to Korean (ko), use proper Korean grammar and vocabulary
5. If translating to Japanese (ja), use proper Japanese grammar and kanji/hiragana
6. If translating to English (en), use natural English expressions
7. Preserve any code blocks (\`\`\`) and inline code (\`) exactly as they are
8. Keep all Slack mentions (<@U...>) unchanged
9. **CRITICAL**: Keep ALL Slack emojis in the format :emoji_name: EXACTLY as they are. Do NOT remove or translate emojis.
   Examples: :smile:, :wave:, :고기_한_덩이:, :fire:, etc. must remain unchanged.
10. Maintain the original formatting including line breaks and paragraph structure
11. Return ONLY the translated text without any additional commentary
12. Technical terms like "API", "ID" can remain in English when appropriate

EXAMPLES:
Example 1 (mixed Korean-Japanese):
Input: "今回のプロジェクトでは韓国시장 진출을目標としています"
Target: ja (Japanese is dominant)
Output: "今回のプロジェクトでは韓国市場進出を目標としています"

Example 2 (with emojis):
Input: ":고기_한_덩이:\n일\n이\n삼"
Target: ja
Output: ":고기_한_덩이:\n一\n二\n三"
(Emoji :고기_한_덩이: is preserved exactly, only Korean numbers translated to Japanese)

Text to translate: "${text}"

Unified ${targetLang} text:`;

      const result = await this.model.invoke(prompt);
      const translatedText = result.content?.toString().trim() || '';
      
      // Validation: Check if translation actually happened
      if (!translatedText || translatedText === text) {
        console.warn(`Translation may have failed - result is empty or unchanged for target: ${targetLang}`);
        return {
          targetLanguage: targetLang,
          translatedText: '',
          success: false,
          error: 'Translation returned empty or unchanged result'
        };
      }
      
      return {
        targetLanguage: targetLang,
        translatedText,
        success: true
      };
      
    } catch (error) {
      console.error(`LangChain translation to ${targetLang} failed:`, error);
      return {
        targetLanguage: targetLang,
        translatedText: '',
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Translate to multiple languages in parallel
   */
  async translateToMultiple(
    text: string, 
    targetLangs: string[], 
    sourceLang?: string
  ): Promise<TranslationResult[]> {
    console.log(`LangChain: Starting translation to ${targetLangs.length} languages:`, targetLangs);
    
    const translationPromises = targetLangs.map(lang => 
      this.translateText(text, lang, sourceLang)
    );
    
    const results = await Promise.allSettled(translationPromises);
    
    return results.map((result, index) => {
      if (result.status === 'fulfilled') {
        return result.value;
      } else {
        console.error(`LangChain translation to ${targetLangs[index]} failed:`, result.reason);
        return {
          targetLanguage: targetLangs[index],
          translatedText: '',
          success: false,
          error: result.reason?.message || 'Unknown error'
        };
      }
    });
  }
}

// Singleton instance
export const langChainTranslationService = new LangChainTranslationService();