import { GoogleGenAI, ThinkingLevel } from '@google/genai';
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
    'Write a cohesive, warm, and dignified "About Me" paragraph for a biodata based strictly on the provided profile fields or notes.',
  rewrite_elegant:
    'Rewrite the provided user notes or draft text into refined, graceful biodata prose without changing or adding any personal facts.',
  family_intro:
    'Compose a respectful, well-structured family introduction paragraph highlighting parents, siblings, values, and hometown using only the provided family details.',
  education_career:
    'Craft a polished education and career summary paragraph highlighting qualifications, institution, role, and experience based strictly on the provided data.',
  partner_pref:
    'Write a polite, respectful, and thoughtful Partner Preferences statement based on the provided notes or profile context without sounding demanding.',
  grammar_fix:
    'Correct grammar, spelling, punctuation, and sentence flow in the provided text while preserving the exact meaning and facts.',
  professional_tone:
    'Convert the provided casual notes into clear, articulate, and dignified formal language suitable for a personal or family biodata.',
  intro_variants:
    'Provide two clearly labeled options using ONLY the provided facts: 1) Short Introduction (2-3 crisp sentences) and 2) Detailed Introduction (a warm 5-6 sentence narrative).',
  job_objective:
    'Write a crisp, achievement-oriented 2-3 sentence Career Objective / Professional Summary for a Job Biodata based strictly on the provided target role, qualifications, skills, and experience.',
};

export interface AiGenerateRequest {
  taskType: AiTaskType;
  styleTone: AiStyleTone;
  language: AiLanguage;
  sourceText?: string;
  biodataContext?: Partial<BiodataContent>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientCapacityError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('500') ||
    raw.includes('INTERNAL')
  );
}

function formatFriendlyAiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);

  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return 'The server Gemini API key is missing or invalid. Please check Settings > Secrets.';
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return 'The AI writing service is temporarily experiencing high traffic. Please wait a few seconds and click Generate Draft again.';
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return 'AI rate limit temporarily reached. Please wait a moment before trying again.';
  }

  // Try extracting clean message if upstream returned JSON
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return parsed.error.message;
    }
  } catch {
    // not JSON
  }

  return raw || 'Unable to generate biodata copy right now.';
}

function hasAnyContextValues(ctx: Partial<BiodataContent>): boolean {
  const sections = [ctx.personal, ctx.educationCareer, ctx.family, ctx.lifestyle, ctx.contact, ctx.jobProfile];
  return sections.some(
    (section) =>
      section &&
      Object.values(section).some(
        (v) =>
          (typeof v === 'string' && v.trim().length > 0) ||
          (Array.isArray(v) && v.length > 0)
      )
  );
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
        jobProfile: req.biodataContext.jobProfile
          ? { ...req.biodataContext.jobProfile, profilePhoto: undefined }
          : undefined,
      }
    : {};

  if (!req.sourceText?.trim() && !hasAnyContextValues(cleanContext)) {
    throw new Error(
      'Please enter some draft notes or fill in profile details in the builder before generating.'
    );
  }

  const systemInstruction = [
    'You are an expert biodata editor helping individuals and families write graceful, honest, culturally respectful personal, career, and family biodata text.',
    'STRICT NON-FABRICATION RULE: Never invent, guess, or embellish facts (such as degrees, income, height, religion, caste, family occupations, hobbies, or cities) that are not explicitly present in the provided JSON context or source text.',
    'If a detail is missing or empty, simply omit it smoothly without mentioning placeholders like "[Insert X]".',
    `Target Language: ${req.language}. Write the entire output naturally in ${req.language} (using authentic Bengali script for Bengali, Devanagari script for Hindi, or natural English for English).`,
    `Writing Style: ${req.styleTone}.`,
    'Keep output clean plain text without markdown asterisks, bullet clutter, or meta commentary. Return only the ready-to-use biodata text.',
  ].join('\n');

  const prompt = [
    `Task: ${taskDesc}`,
    req.sourceText?.trim() ? `User Draft / Notes:\n${req.sourceText.trim()}` : '',
    hasAnyContextValues(cleanContext)
      ? `Verified Profile Facts (JSON):\n${JSON.stringify(cleanContext, null, 2)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const attempts: Array<{ model: string; useLowThinking: boolean; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', useLowThinking: true, delayMs: 0 },
    { model: 'gemini-3.1-flash-lite', useLowThinking: false, delayMs: 500 },
    { model: 'gemini-3.1-flash-lite', useLowThinking: false, delayMs: 1000 },
  ];

  let lastError: unknown;

  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await sleep(attempt.delayMs);
    }
    try {
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: prompt,
        config: {
          systemInstruction,
          ...(attempt.useLowThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });

      const text = (response.text ?? '').trim();
      if (text) {
        return text;
      }
    } catch (err) {
      lastError = err;
      if (!isTransientCapacityError(err)) {
        throw new Error(formatFriendlyAiError(err));
      }
    }
  }

  throw new Error(formatFriendlyAiError(lastError));
}
