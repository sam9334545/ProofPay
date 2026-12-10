"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * A small, dependency-free language switch (English / Hindi).
 *
 * Write the English text in the code and wrap it: t("Release payment"). The Hindi table below is keyed by that English
 * text, so anything not in the table simply stays English. Dynamic parts use {name} placeholders:
 * t("Paid {amount} to {vendor}.", { amount, vendor }). The choice is kept in this browser (localStorage).
 * Only the screens a person walks through are translated; long marketing copy on the landing page stays English.
 */

export type Lang = "en" | "hi";
const KEY = "pp_lang";
const listeners = new Set<() => void>();

const read = (): Lang => {
  try {
    return localStorage.getItem(KEY) === "hi" ? "hi" : "en";
  } catch {
    return "en";
  }
};
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
};

export function setLang(lang: Lang) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* private mode: the choice just will not stick */
  }
  listeners.forEach((f) => f());
}

export const useLang = (): Lang => useSyncExternalStore(subscribe, read, () => "en");

export type Vars = Record<string, string | number>;
const fill = (text: string, vars?: Vars) => (vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text);

/** Pure translate, usable anywhere (tests, server). */
export function translate(lang: Lang, en: string, vars?: Vars): string {
  return fill(lang === "hi" ? (HI[en] ?? en) : en, vars);
}

export function useT() {
  const lang = useLang();
  return useCallback((en: string, vars?: Vars) => translate(lang, en, vars), [lang]);
}

/** English-only fallback with the same shape as useT(), for code that has no hook available. */
export const plain = (en: string, vars?: Vars) => fill(en, vars);

export function LangToggle({ className = "" }: { className?: string }) {
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang === "hi" ? "hi" : "en";
  }, [lang]);
  return (
    <div role="group" aria-label="Language" className={`inline-flex border border-line font-mono text-[0.7rem] ${className}`}>
      {(["en", "hi"] as const).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
          className={`px-2.5 py-1 ${lang === l ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"}`}
        >
          {l === "en" ? "EN" : "हिन्दी"}
        </button>
      ))}
    </div>
  );
}

const HI: Record<string, string> = {
  /* general */
  "Back to site": "साइट पर वापस",
  OWNER: "मालिक",
  VENDOR: "विक्रेता",
  "Get started": "शुरू करें",
  "Owner dashboard": "मालिक का डैशबोर्ड",
  "Vendor dashboard": "विक्रेता का डैशबोर्ड",
  "Recent activity": "हाल की गतिविधि",
  "TESTNET · DemoINR has no value": "टेस्टनेट · DemoINR (नकली रुपये) का कोई मूल्य नहीं",

  "GST invoice": "GST इनवॉइस",

  /* sign in */
  "Sign up": "साइन अप",
  "Log in": "लॉग इन",
  "Vendor log in": "विक्रेता लॉग इन",
  "Welcome back": "वापसी पर स्वागत है",
  "Sell on ProofPay": "ProofPay पर बेचें",
  "Welcome to ProofPay": "ProofPay में आपका स्वागत है",
  "Log in with the same wallet you signed up with. There is no password.": "उसी वॉलेट से लॉग इन करें जिससे साइन अप किया था। कोई पासवर्ड नहीं है।",
  "Get paid by AI agents that are proven to be authorized. Sign in with MetaMask: your wallet is your identity, there is no password.":
    "ऐसे AI एजेंटों से भुगतान पाएँ जिनका अधिकार साबित है। MetaMask से साइन इन करें: आपका वॉलेट ही आपकी पहचान है, पासवर्ड की ज़रूरत नहीं।",
  "Sign in with MetaMask. Your wallet is your identity here, so there is no password to make.": "MetaMask से साइन इन करें। यहाँ आपका वॉलेट ही आपकी पहचान है, इसलिए पासवर्ड बनाने की ज़रूरत नहीं।",
  "Go to your vendor dashboard": "अपने विक्रेता डैशबोर्ड पर जाएँ",
  "Go to your dashboard": "अपने डैशबोर्ड पर जाएँ",
  "Not you? Log out": "आप नहीं हैं? लॉग आउट करें",
  "Waiting for MetaMask…": "MetaMask का इंतज़ार…",
  "Log in with MetaMask": "MetaMask से लॉग इन करें",
  "Connect MetaMask": "MetaMask जोड़ें",
  "No MetaMask? Use a demo wallet": "MetaMask नहीं है? डेमो वॉलेट इस्तेमाल करें",
  "A demo wallet is a test-only key kept in this browser. Never send real money to it.": "डेमो वॉलेट सिर्फ़ टेस्ट के लिए इसी ब्राउज़र में रखी चाबी है। इसमें कभी असली पैसे न भेजें।",
  "Your demo wallet stays in this browser, so you can log back in to the same account.": "आपका डेमो वॉलेट इसी ब्राउज़र में रहता है, इसलिए आप उसी अकाउंट में दोबारा लॉग इन कर सकते हैं।",
  "Base Sepolia testnet · signing in costs nothing and moves no funds · DemoINR has no value": "Base Sepolia टेस्टनेट · साइन इन मुफ़्त है और कोई पैसा नहीं हिलता · DemoINR का कोई मूल्य नहीं",
  "Creating your account…": "आपका अकाउंट बन रहा है…",
  Continue: "आगे बढ़ें",
  "Open your vendor dashboard": "अपना विक्रेता डैशबोर्ड खोलें",
  "Open your dashboard": "अपना डैशबोर्ड खोलें",

  /* owner dashboard */
  "Total budget": "कुल बजट",
  "Given to helpers": "सहायकों को दिया",
  "Spent on orders": "ऑर्डर पर खर्च",
  "Still free": "अभी बचा हुआ",
  "My agents": "मेरे एजेंट",
  Marketplace: "बाज़ार",
  Orders: "ऑर्डर",
  "Spend review": "खर्च की समीक्षा",
  Reputation: "साख",
  Activity: "गतिविधि",
  "Time Machine": "टाइम मशीन",
  "Immune (SIM)": "इम्यून (नकली)",
  Datasets: "डेटासेट",
  "Get going in three steps": "तीन कदम में शुरू करें",
  "Create an agent and give it a budget": "एक एजेंट बनाएँ और उसे बजट दें",
  "Let it buy a service from a vendor": "उसे किसी विक्रेता से सेवा खरीदने दें",
  "Check the delivery and release the payment": "डिलीवरी जाँचें और भुगतान जारी करें",
  "Create agent": "एजेंट बनाएँ",
  "Open marketplace": "बाज़ार खोलें",
  "See orders": "ऑर्डर देखें",
  "Emergency Kill Switch": "आपातकालीन किल स्विच",

  /* vendor dashboard */
  "Waiting for you": "आपके जवाब का इंतज़ार",
  "In escrow": "एस्क्रो में सुरक्षित",
  "Paid to you": "आपको मिला भुगतान",
  "Your track record": "आपका रिकॉर्ड",
  "new requests": "नए अनुरोध",
  "locked for your jobs": "आपके कामों के लिए सुरक्षित",
  "no replies yet": "अभी कोई जवाब नहीं",
  New: "नया",
  "New requests": "नए अनुरोध",
  "In progress": "काम जारी",
  Delivered: "डिलीवर हुआ",
  Finished: "पूरे हुए",
  Insights: "जानकारी",
  Market: "बाज़ार",
  "All orders": "सभी ऑर्डर",
  "My services": "मेरी सेवाएँ",

  /* order status */
  "Blocked by Guardian": "गार्डियन ने रोका",
  "Waiting for owner to fund": "मालिक के पैसे लगाने का इंतज़ार",
  "Waiting for vendor": "विक्रेता का इंतज़ार",
  "Delivered, waiting for owner": "डिलीवर हुआ, मालिक की मंज़ूरी बाकी",
  "Sent back to vendor": "विक्रेता को वापस भेजा",
  "Disputed (Court)": "विवाद (कोर्ट में)",
  "Settled (Split payout)": "निपटारा (बँटा भुगतान)",
  Paid: "भुगतान हुआ",
  Declined: "अस्वीकार",
  Cancelled: "रद्द",
  "Expired, refunded": "समय खत्म, पैसे लौटाए",
  Refunded: "पैसे लौटाए",

  /* order actions */
  "Release {amount} to {vendor}": "{vendor} को {amount} जारी करें",
  "Send it back": "वापस भेजें",
  "Reject and refund": "अस्वीकार करें और पैसे लौटाएँ",
  "Open Dispute Court": "विवाद कोर्ट खोलें",
  "Cancel and get a refund": "रद्द करें और पैसे वापस पाएँ",
  Accept: "स्वीकार करें",
  Decline: "मना करें",
  "Deliver your work": "अपना काम डिलीवर करें",
  "Send delivery": "डिलीवरी भेजें",

  /* payment promise */
  "Delivered. Look it over, then release the payment or send it back with a reason.": "डिलीवरी हो गई। इसे देखें, फिर भुगतान जारी करें या कारण बताकर वापस भेजें।",
  "{amount} stays locked in escrow. The owner has {left} to release it or send it back with a reason. If they stay silent, it is released to you automatically.":
    "{amount} एस्क्रो में सुरक्षित है। मालिक के पास इसे जारी करने या कारण बताकर वापस भेजने के लिए {left} हैं। अगर वे चुप रहे, तो पैसे अपने-आप आपको मिल जाएँगे।",
  "{amount} stays locked in escrow. The owner has {left} to release it or send it back with a reason. If they stay silent, and the delivery checks failed, it waits for the owner or Court.":
    "{amount} एस्क्रो में सुरक्षित है। मालिक के पास इसे जारी करने या कारण बताकर वापस भेजने के लिए {left} हैं। अगर वे चुप रहे और डिलीवरी की जाँच विफल रही, तो पैसे मालिक या कोर्ट के फ़ैसले तक रुके रहेंगे।",
  "You have {left} to release or send it back. If you stay silent the payment is released to the vendor automatically.":
    "आपके पास जारी करने या वापस भेजने के लिए {left} हैं। चुप रहे तो भुगतान अपने-आप विक्रेता को चला जाएगा।",
  "You have {left} to release or send it back. The delivery checks failed, so nothing is paid automatically.":
    "आपके पास जारी करने या वापस भेजने के लिए {left} हैं। डिलीवरी की जाँच विफल रही, इसलिए अपने-आप कोई भुगतान नहीं होगा।",
  "The review time ended, but the delivery checks failed, so the money stays in escrow until the owner or Court decides.":
    "समीक्षा का समय खत्म हो गया, पर डिलीवरी की जाँच विफल रही, इसलिए पैसे मालिक या कोर्ट के फ़ैसले तक एस्क्रो में रहेंगे।",
  "The review time has ended. The payment is being released.": "समीक्षा का समय खत्म हो गया। भुगतान जारी हो रहा है।",
  "Paid automatically. The review time ended with no objection, so {amount} is yours.":
    "भुगतान अपने-आप हो गया। समीक्षा का समय बिना आपत्ति खत्म हुआ, इसलिए {amount} आपके हैं।",
  "Paid {amount} to {vendor} automatically, because the review time ended with no objection.":
    "समीक्षा का समय बिना आपत्ति खत्म होने पर {vendor} को {amount} का भुगतान अपने-आप हो गया।",
  "Delivered.": "डिलीवर हो गया।",
  "Payment released automatically (review time ended)": "भुगतान अपने-आप जारी हुआ (समीक्षा का समय खत्म)",
  "Indian law (MSMED Act s.15) expects micro and small suppliers to be paid within {days} days, or {agreed} with a written agreement. This promise is much shorter. Information, not legal advice.":
    "भारतीय कानून (MSMED अधिनियम, धारा 15) के अनुसार सूक्ष्म और लघु आपूर्तिकर्ताओं को {days} दिन में, या लिखित समझौते पर {agreed} दिन में भुगतान मिलना चाहिए। यह वादा उससे काफ़ी छोटा है। यह जानकारी है, कानूनी सलाह नहीं।",
};
