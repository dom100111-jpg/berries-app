import { supabase } from "../lib/supabase";

export const CLASSROOM_TRANSLATION_LANGUAGES = [
  { code: "en", label: "English" }, { code: "zh-Hant", label: "Traditional Chinese" }, { code: "zh-Hans", label: "Simplified Chinese" },
  { code: "es", label: "Spanish" }, { code: "fr", label: "French" }, { code: "de", label: "German" }, { code: "pt", label: "Portuguese" },
  { code: "ar", label: "Arabic" }, { code: "sw", label: "Swahili" }, { code: "zu", label: "Zulu" }, { code: "ja", label: "Japanese" }, { code: "ko", label: "Korean" },
] as const;

export class TranslationEngine {
  async translate(classroomId: string, text: string, targetLanguage: string): Promise<{ translatedText: string; detectedLanguage: string | null }> {
    const { data, error } = await supabase.functions.invoke("classroom-translate", { body: { classroomId, text, targetLanguage } });
    if (error) throw error;
    if (!data?.translatedText) throw new Error(data?.error || "The message could not be translated.");
    return { translatedText: String(data.translatedText), detectedLanguage: data.detectedLanguage ? String(data.detectedLanguage) : null };
  }
}
