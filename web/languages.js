// Selectable locales are candidates, never a promise of installed speech/voice models.
const rows = [
  ["en-US", "English", "en"],
  ["zh-CN", "Mandarin Chinese", "zh"],
  ["hi-IN", "Hindi", "hi"],
  ["es-ES", "Spanish", "es"],
  ["ar-SA", "Modern Standard Arabic", "ar"],
  ["fr-FR", "French", "fr"],
  ["bn-IN", "Bengali", "bn"],
  ["pt-BR", "Portuguese", "pt"],
  ["id-ID", "Indonesian", "id"],
  ["ur-PK", "Urdu"],
  ["ru-RU", "Russian", "ru"],
  ["de-DE", "German", "de"],
  ["ja-JP", "Japanese", "ja"],
  ["pcm-NG", "Nigerian Pidgin"],
  ["arz-EG", "Egyptian Arabic"],
  ["mr-IN", "Marathi", "mr"],
  ["vi-VN", "Vietnamese", "vi"],
  ["te-IN", "Telugu", "te"],
  ["sw-KE", "Swahili"],
  ["ha-NG", "Hausa"],
  ["tr-TR", "Turkish", "tr"],
  ["pnb-Arab-PK", "Western Punjabi"],
  ["tl-PH", "Tagalog"],
  ["ta-IN", "Tamil", "ta"],
  ["yue-HK", "Cantonese"],
  ["wuu-CN", "Wu Chinese"],
  ["fa-IR", "Persian"],
  ["ko-KR", "Korean", "ko"],
  ["am-ET", "Amharic"],
  ["th-TH", "Thai", "th"],
];
export const catalog = Object.freeze(
  rows.map(([id, label, translation]) =>
    Object.freeze({
      id,
      label,
      translation: translation ?? null,
      nativeSpeakerTest: "untested",
    }),
  ),
);
export const locales = Object.freeze(catalog.map((x) => x.id));
export const languageOf = (value) =>
  locales.includes(value) ? value : "en-US";
export function translationCode(value) {
  const exact = catalog.find(
    (entry) => entry.id.toLowerCase() === String(value).toLowerCase(),
  );
  if (exact) return exact.translation;
  return catalog.some((entry) => entry.translation === value) ? value : null;
}
export function addLanguageOptions(select) {
  for (const { id, label } of catalog) {
    const option = select.ownerDocument.createElement("option");
    option.value = id;
    option.textContent = label + " (untested)";
    select.append(option);
  }
}
