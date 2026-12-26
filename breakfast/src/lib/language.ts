export function spanishForRequest(cookie: string | null, country?: string | null) {
  const choice = cookie?.match(/(?:^|;\s*)micks_lang=(es|en)(?:;|$)/)?.[1];
  return choice ? choice === "es" : country?.toUpperCase() === "MX";
}
