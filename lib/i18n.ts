/**
 * English translations, keyed by the Bengali text shown in the app. Anything missing
 * here falls back to Bengali, so screens never break — add entries as screens are translated.
 * {name}-style placeholders are filled by t(text, { name }).
 */
import FULL from "./i18n-en.json" with { type: "json" };

export type Lang = "bn" | "en";

export const EN: Record<string, string> = {
  // navigation
  "প্রকাশ": "Publish",
  "ড্যাশবোর্ড": "Dashboard",
  "সব পোস্ট": "All posts",
  "ক্যালেন্ডার": "Calendar",
  "যোগাযোগ ও ফলাফল": "Engage & results",
  "ইনবক্স": "Inbox",
  "অ্যানালিটিক্স": "Analytics",
  "সম্পদ": "Assets",
  "মিডিয়া লাইব্রেরি": "Media library",
  "অ্যাকাউন্ট ও ব্র্যান্ড": "Accounts & brands",
  "প্রশাসন": "Admin",
  "টিম ও সেটিংস": "Team & settings",
  "API ও Webhook": "API & webhooks",
  "অডিট লগ": "Audit log",
  "নতুন পোস্ট": "New post",
  "মূল অংশে যান": "Skip to content",
  "মেনু": "Menu",
  "মেনু খুলুন": "Open menu",
  "মেনু বন্ধ করুন": "Close menu",
  "খুঁজুন বা কোথাও যান…": "Search or jump to…",
  "খুঁজুন বা কোথাও যান (Ctrl+K)": "Search or jump to (Ctrl+K)",
  "পাতার নাম বা পোস্টের লেখা…": "Page name or post text…",
  "কিছু পাওয়া যায়নি": "Nothing found",
  "পোস্টে খুঁজুন: “{q}”": "Search posts: “{q}”",
  "↑↓ বাছাই": "↑↓ select",
  "Enter খুলুন": "Enter open",
  "Esc বন্ধ": "Esc close",
  "লগআউট": "Log out",
  "প্রোফাইল ও নিরাপত্তা": "Profile & security",
  "নোটিফিকেশন": "Notifications",
  "সব পড়া হয়েছে": "Mark all read",
  "কোনো নোটিফিকেশন নেই": "No notifications",
  "লাইট মোড": "Light mode",
  "ডার্ক মোড": "Dark mode",
  "লোড হচ্ছে…": "Loading…",
  "লোড হচ্ছে": "Loading",

  // page headers
  "স্বাগতম, {name}": "Welcome, {name}",
  "একবার লিখুন — সব প্ল্যাটফর্মে যাক। আজকের অবস্থা এক নজরে।": "Write once, post everywhere. Today at a glance.",
  "খুঁজুন, ফিল্টার করুন, অনুমোদন দিন, আবার চেষ্টা করুন": "Search, filter, approve and retry",
  "শিডিউল করা পোস্ট টেনে অন্য দিনে সরাতে পারবেন": "Drag a scheduled post to another day to move it",
  "আমাদের পোস্টে আসা মন্তব্য, সব প্ল্যাটফর্ম থেকে এক জায়গায় — এখান থেকেই উত্তর দিন": "Comments on our posts from every platform in one place — reply right here",
  "প্ল্যাটফর্ম থেকে লাইক, মন্তব্য, শেয়ার ও দেখার সংখ্যা": "Likes, comments, shares and views from each platform",
  "টিমের সব ছবি ও ভিডিও এক জায়গায় — কম্পোজারে “লাইব্রেরি থেকে” বেছে আবার ব্যবহার করুন": "All your team's images and videos — reuse them from the composer",
  "প্রতি প্ল্যাটফর্মে যত খুশি অ্যাকাউন্ট যুক্ত করুন, ব্র্যান্ড অনুযায়ী ভাগ করুন, ক্লায়েন্টকে লিংক পাঠান": "Connect any number of accounts per platform, group them by brand, send clients a connect link",
  "ইন্টিগ্রেশন": "Integrations",
  "অন্য সফটওয়্যার (ওয়েবসাইট, Zapier, n8n, নিজের স্ক্রিপ্ট) Social Hub-এর সাথে যুক্ত করুন": "Connect other software (your website, Zapier, n8n, your own scripts) to Social Hub",
  "একবার লিখুন — বেছে নেওয়া সব অ্যাকাউন্টে যাবে। ডানে দেখুন কেমন দেখাবে।": "Write once — it goes to every account you pick. The preview on the right shows how it will look.",
  "কোথায় যাবে": "Where",
  "কী লিখবেন": "What",
  "কখন যাবে": "When",
  "প্রোফাইল ও নিরাপত্তা_sub": "Your sign-in, alerts and language",

  // dashboard
  "মোট পোস্ট": "Total posts",
  "শিডিউল করা": "Scheduled",
  "সামনে যাবে": "Coming up",
  "পোস্ট হয়েছে": "Published",
  "অনুমোদন বাকি": "Awaiting approval",
  "রিভিউর অপেক্ষায়": "Waiting for review",
  "ব্যর্থ": "Failed",
  "নজর দরকার": "Needs attention",
  "না-পড়া মন্তব্য": "Unread comments",
  "সামনে যা যাবে": "Up next",
  "কিছু শিডিউল করা নেই": "Nothing scheduled",
  "আপনার নজর দরকার": "Needs your attention",
  "সব ঠিক আছে": "All good",
  "সাম্প্রতিক কার্যকলাপ": "Recent activity",
  "এখনো কিছু হয়নি": "Nothing yet",
  "দেখুন": "View",
  "আবার Connect করুন": "Reconnect",
  "অ্যাকাউন্ট যুক্ত করুন": "Add an account",
  "এখনো কোনো সোশ্যাল অ্যাকাউন্ট যুক্ত হয়নি। প্রথমে অ্যাকাউন্ট যুক্ত করুন, তারপর পোস্ট করুন।": "No social accounts yet. Add an account first, then post.",
  "{n}টি অ্যাকাউন্টে নজর দরকার:": "{n} account(s) need attention:",
  "{n}টি ড্রাফট": "{n} drafts",
  "গত ৭ দিনে {n}টি অ্যাকাউন্টে": "{n} account posts in the last 7 days",
  "ফাইল-পোস্ট": "File post",

  // auth
  "আবার স্বাগতম": "Welcome back",
  "আপনার টিমের অ্যাকাউন্ট দিয়ে লগইন করুন": "Sign in with your team account",
  "অ্যাকাউন্ট নেই? আপনার টিমের Admin-এর কাছে আমন্ত্রণ লিংক চান।": "No account? Ask your team's admin for an invite link.",
  "ইমেইল": "Email",
  "পাসওয়ার্ড": "Password",
  "পাসওয়ার্ড ভুলে গেছেন?": "Forgot password?",
  "লগইন": "Sign in",
  "লগইন হচ্ছে…": "Signing in…",
  "২-ধাপের যাচাই": "Two-step verification",
  "ফোনের অথেনটিকেটর অ্যাপে (Google Authenticator, Authy …) যে ৬ অঙ্কের কোড দেখাচ্ছে সেটা দিন": "Enter the 6-digit code from your authenticator app (Google Authenticator, Authy …)",
  "কোড": "Code",
  "যাচাই করুন": "Verify",
  "যাচাই হচ্ছে…": "Verifying…",
  "← অন্য অ্যাকাউন্টে লগইন": "← Use another account",
  "আপনার ইমেইল দিন — নতুন পাসওয়ার্ড দেওয়ার লিংক পাঠানো হবে": "Enter your email and we'll send you a link to set a new password",
  "← লগইনে ফিরুন": "← Back to sign in",
  "লিংক পাঠান": "Send link",
  "পাঠানো হচ্ছে…": "Sending…",

  // profile
  "ভাষা": "Language",
  "অ্যাপ কোন ভাষায় দেখাবে": "Language for the app",
  "২-ধাপের লগইন (2FA)": "Two-step sign-in (2FA)",
  "চালু": "On",
  "বন্ধ": "Off",
  "চালু করুন": "Turn on",
  "বন্ধ করুন": "Turn off",
  "ই-মেইল অ্যালার্ট": "Email alerts",
  "সেভ করুন": "Save",
  "বাতিল": "Cancel",
};

/** The full dictionary: every Bengali string in the app (scripts/i18n-extract.mjs finds them), with the hand-tuned ones above winning. */
const DICT: Record<string, string> = { ...(FULL as Record<string, string>), ...EN };

export function translate(text: string, lang: Lang, vars?: Record<string, string | number>): string {
  let out = lang === "en" ? (DICT[text] ?? translateText(text) ?? text) : text;
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
  return lang === "en" ? latinDigits(out) : out;
}

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
export const latinDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
/** Bengali letters (not digits or punctuation): text still holding these is untranslated. */
export const hasBangla = (s: string) => /[ঀ-৥ৰ-৿]/.test(s);

/** Keys with {placeholders} become regexes: "{0}টি পোস্ট" matches "৫টি পোস্ট". */
type Pattern = { re: RegExp; names: string[]; en: string; hint: string };
let patterns: Pattern[] | null = null;
function getPatterns(): Pattern[] {
  if (patterns) return patterns;
  patterns = [];
  for (const [bn, en] of Object.entries(DICT)) {
    const names = [...bn.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    if (!names.length) continue;
    const parts = bn.split(/\{\w+\}/);
    const hint = parts.reduce((a, b) => (b.trim().length > a.length ? b.trim() : a), "");
    if (hint.length < 2) continue; // too little fixed text to match safely
    const src = parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(.+?)");
    patterns.push({ re: new RegExp(`^${src}$`, "s"), names, en, hint });
  }
  // longest fixed text first, so the most specific pattern wins
  patterns.sort((a, b) => b.hint.length - a.hint.length);
  return patterns;
}

/**
 * English for one piece of UI text, or null when there is none. Exact match first, then a
 * pattern; a filled-in value that is itself Bengali must translate too — so a user's own
 * Bengali caption is never half-translated just because it ends like a UI string.
 */
export function translateText(text: string, depth = 0): string | null {
  const exact = DICT[text];
  if (exact !== undefined) return exact;
  if (depth > 2 || !hasBangla(text)) return null;
  for (const p of getPatterns()) {
    if (!text.includes(p.hint)) continue;
    const m = p.re.exec(text);
    if (!m) continue;
    const values: Record<string, string> = {};
    let ok = true;
    p.names.forEach((name, i) => {
      const v = m[i + 1];
      if (!hasBangla(v)) values[name] = v;
      else {
        const t = translateText(v.trim(), depth + 1);
        if (t === null) ok = false;
        else values[name] = v.replace(v.trim(), t);
      }
    });
    if (!ok) continue;
    return p.en.replace(/\{(\w+)\}/g, (_, n: string) => values[n] ?? "");
  }
  return null;
}
