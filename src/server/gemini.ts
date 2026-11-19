import { GoogleGenAI } from '@google/genai';
import type { AiLanguage, AiStyleTone, AiTaskType, BiodataContent } from '../types/biodata';

let cachedClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

const TASK_INSTRUCTIONS: Record<AiTaskType, string> = {
  about_me:
    'Write a cohesive, warm, and dignified "About Me" paragraph for a marriage biodata based strictly on the provided profile fields.',
  rewrite_elegant:
    'Rewrite the provided user notes or draft text into refined, graceful marriage biodata prose without changing or adding any personal facts.',
  family_intro:
    'Compose a respectful, well-structured family introduction paragraph highlighting parents, siblings, values, and hometown using only the provided family details.',
  education_career:
    'Craft a polished education and career summary paragraph highlighting qualifications, institution, role, and experience based strictly on the provided data.',
  partner_pref:
    'Write a polite, respectful, and thoughtful Partner Preferences statement based on the provided notes or profile context without sounding demanding.',
  grammar_fix:
    'Correct grammar, spelling, punctuation, and sentence flow in the provided text while preserving the exact meaning and facts.',
  professional_tone:
    'Convert the provided casual notes into clear, articulate, and dignified formal language suitable for a family marriage biodata.',
  intro_variants:
    'Provide two clearly labeled options using ONLY the provided facts: 1) Short Introduction (2-3 crisp sentences) and 2) Detailed Introduction (a warm 5-6 sentence narrative).',
};

export interface AiGenerateRequest {
  taskType: AiTaskType;
  styleTone: AiStyleTone;
  language: AiLanguage;
  sourceText?: string;
  biodataContext?: Partial<BiodataContent>;
}

export async function generateBiodataCopy(req: AiGenerateRequest): Promise<string> {
  const ai = getAiClient();

  const taskDesc = TASK_INSTRUCTIONS[req.taskType] || TASK_INSTRUCTIONS.about_me;

  // Strip base64 profile photo before sending context to Gemini
  const cleanContext = req.biodataContext
    ? {
        ...req.biodataContext,
        personal: req.biodataContext.personal
          ? { ...req.biodataContext.personal, profilePhoto: undefined }
          : undefined,
      }
    : {};

  const systemInstruction = [
    'You are an expert matrimonial biodata editor helping families and individuals write graceful, honest, culturally respectful marriage biodata text.',
    'STRICT NON-FABRICATION RULE: Never invent, guess, or embellish facts (such as degrees, income, height, religion, caste, family occupations, hobbies, or cities) that are not explicitly present in the provided JSON context or source text.',
    'If a detail is missing or empty, simply omit it smoothly without mentioning placeholders like "[Insert X]".',
    `Target Language: ${req.language}. Write the entire output naturally in ${req.language} (using authentic Bengali script for Bengali, Devanagari script for Hindi, or natural English for English).`,
    `Writing Style: ${req.styleTone}.`,
    'Keep output clean plain text without markdown asterisks, bullet clutter, or meta commentary. Return only the ready-to-use biodata text.',
  ].join('\n');

  const prompt = [
    `Task: ${taskDesc}`,
    req.sourceText?.trim() ? `User Draft / Notes:\n${req.sourceText.trim()}` : '',
    Object.keys(cleanContext).length > 0
      ? `Verified Profile Facts (JSON):\n${JSON.stringify(cleanContext, null, 2)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction,
    },
  });

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('The AI assistant returned an empty response. Please try again.');
  }
  return text;
}
