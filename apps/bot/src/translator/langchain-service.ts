import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { envConfig } from '../config/env';
import type { TranslationResult } from './translate';

/**
 * LangChain-based translation service
 * Provides retry logic, prompt management, and observability
 */
export class LangChainTranslationService {
  private model: ChatGoogleGenerativeAI;
  private apiKey: string;

  constructor(apiKey?: string) {
    this.apiKey = apiKey || envConfig.geminiApiKey;
    this.model = new ChatGoogleGenerativeAI({
      modelName: envConfig.modelName,
      apiKey: this.apiKey,
      maxRetries: envConfig.retryMax,
    });
  }

  /**
   * Update API key (useful for switching between client keys)
   */
  updateApiKey(apiKey: string): void {
    if (this.apiKey !== apiKey) {
      this.apiKey = apiKey;
      this.model = new ChatGoogleGenerativeAI({
        modelName: envConfig.modelName,
        apiKey: this.apiKey,
        maxRetries: envConfig.retryMax,
      });
    }
  }

  /**
   * Create a new instance with a specific API key
   */
  static withApiKey(apiKey: string): LangChainTranslationService {
    return new LangChainTranslationService(apiKey);
  }

  /**
   * Detect language using LangChain
   */
  async detectLanguage(text: string): Promise<string> {
    try {
      // Heuristic: Prefer fast deterministic detection using script characters
      const sample = (text || '').slice(0, 500);
      const trimmed = sample.trimStart();
      const firstChar = trimmed.charAt(0);
      const hangulRegex = /[가-힣]/g; // Hangul syllables
      const kanaRegex = /[\u3040-\u309F\u30A0-\u30FF]/g; // Hiragana + Katakana

      const isFirstHangul = /[가-힣]/.test(firstChar);
      const isFirstKana = /[\u3040-\u309F\u30A0-\u30FF]/.test(firstChar);

      const hangulCount = (sample.match(hangulRegex) || []).length;
      const kanaCount = (sample.match(kanaRegex) || []).length;

      // Rule 1: If first non-space char clearly indicates a language, use it
      if (isFirstHangul && hangulCount >= 1) {
        return 'ko';
      }
      if (isFirstKana && kanaCount >= 1) {
        return 'ja';
      }

      // Rule 2: Use dominant script counts with a small margin
      if (hangulCount > kanaCount * 1.1 && hangulCount >= 2) {
        return 'ko';
      }
      if (kanaCount > hangulCount * 1.1 && kanaCount >= 2) {
        return 'ja';
      }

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
   * Translate text using LangChain
   */
  async translateText(text: string, targetLang: string, sourceLang?: string): Promise<TranslationResult> {
    try {
      const sourceInfo = sourceLang ? `from ${sourceLang}` : '';
      const prompt = `You are a professional translator. Translate the following text ${sourceInfo} to ${targetLang}.

CRITICAL REQUIREMENTS:
1. **TRANSLATE EVERYTHING** - Convert the ENTIRE text to ${targetLang}, regardless of the original language mix.
2. The text contains MIXED LANGUAGES - translate ALL words, phrases, and sentences to ${targetLang}.
3. DO NOT keep any part in the original language. EVERY word must be in ${targetLang}.
4. You MUST produce ${targetLang} output. DO NOT return the original text or partially translated text.
5. If translating to Korean (ko), use proper Korean grammar and vocabulary
6. If translating to Japanese (ja), use proper Japanese grammar and kanji/hiragana
7. If translating to English (en), use natural English expressions
8. Preserve any code blocks (\`\`\`) and inline code (\`) exactly as they are
9. Keep all Slack mentions (<@U...>) unchanged
10. **CRITICAL**: Keep ALL Slack emojis in the format :emoji_name: EXACTLY as they are. Do NOT remove or translate emojis.
    Examples: :smile:, :wave:, :고기_한_덩이:, :fire:, etc. must remain unchanged.
11. Maintain the original formatting including line breaks and paragraph structure
12. Return ONLY the translated text without any additional commentary
13. Technical terms like "API", "ID" can remain in English when appropriate

EXAMPLES:

Example 1 (Short mixed text - Japanese to Korean):
Input: "今回のプロジェクトでは韓国시장 진출を目標としています"
Target: ko
Output: "이번 프로젝트에서는 한국 시장 진출을 목표로 하고 있습니다"
(ALL Japanese text converted to Korean)

Example 2 (Long mixed text - Japanese to Korean):
Input: "今回のプロジェクトでは韓国시장 진출を目標としています。特に20代から30代の顧客層に焦点を当て、彼らの需要와 선호도を詳細に分析しました"
Target: ko
Output: "이번 프로젝트에서는 한국 시장 진출을 목표로 하고 있습니다. 특히 20대부터 30대의 고객층에 초점을 맞추고 그들의 수요와 선호도를 상세히 분석했습니다"
(ALL text converted to Korean - Japanese words AND Korean words both in final Korean)

Example 3 (Korean to Japanese):
Input: "오늘의 회의는 午後3時에 시작합니다"
Target: ja
Output: "今日の会議は午後3時に始まります"
(ALL text converted to Japanese)

Example 4 (With emojis):
Input: ":고기_한_덩이:\n일\n이\n삼"
Target: ja
Output: ":고기_한_덩이:\n一\n二\n三"
(Emoji preserved exactly)

Text to translate: "${text}"

Translated ${targetLang} text:`;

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