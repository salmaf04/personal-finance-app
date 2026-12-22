"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import en from "@/messages/en.json";
import es from "@/messages/es.json";
import { setFormatLocale } from "./format";

export type Lang = "en" | "es";
export const LANGS: { code: Lang; label: string }[] = [
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
];

const STORAGE_KEY = "lang";
type Tree = { [key: string]: string | Tree };

/** { a: { b: "x" } } -> { "a.b": "x" } */
function flatten(tree: Tree, prefix = "", out: Record<string, string> = {}) {
  for (const [k, v] of Object.entries(tree)) {
    if (typeof v === "string") out[prefix + k] = v;
    else flatten(v, `${prefix}${k}.`, out);
  }
  return out;
}

const MESSAGES: Record<Lang, Record<string, string>> = { en: flatten(en), es: flatten(es) };

export type TFunction = (key: string, params?: Record<string, string | number>) => string;
/** Translates text that comes from data or the API (category names, error messages…); unknown text is returned as is. */
export type TxFunction = (group: string, text: string) => string;

export function translate(lang: Lang, key: string, params?: Record<string, string | number>): string {
  let text = MESSAGES[lang][key] ?? MESSAGES.en[key] ?? key;
  if (params) text = text.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? `{${name}}`));
  return text;
}

/** Same slug rule as the keys in messages/*.json: first five words, lowercase, joined with "_". */
function slug(text: string) {
  return (text.match(/[A-Za-z0-9]+/g) ?? []).slice(0, 5).join("_").toLowerCase();
}

function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "es") return saved;
  } catch {
    /* storage unavailable */
  }
  return typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("es") ? "es" : "en";
}

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: TFunction; tx: TxFunction }>({
  lang: "en",
  setLang: () => {},
  t: (k, p) => translate("en", k, p),
  tx: (_, text) => text,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    // Read the saved/browser language after hydration to avoid a server/client mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLangState(detectLang());
  }, []);

  setFormatLocale(lang);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo(
    () => ({
      lang,
      setLang: (l: Lang) => {
        setLangState(l);
        try {
          localStorage.setItem(STORAGE_KEY, l);
        } catch {
          /* storage unavailable */
        }
      },
      t: ((key, params) => translate(lang, key, params)) as TFunction,
      tx: ((group, text) => MESSAGES[lang][`${group}.${slug(text)}`] ?? text) as TxFunction,
    }),
    [lang],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useT = () => useContext(Ctx).t;
export const useTx = () => useContext(Ctx).tx;
export const useLang = () => {
  const { lang, setLang } = useContext(Ctx);
  return { lang, setLang };
};
