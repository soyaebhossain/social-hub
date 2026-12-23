import { apiFetch } from "../http";
import { isImage, isVideo, toBlob } from "../media";
import type { LoadedMedia } from "../types";
import type { Creds, PlatformAdapter } from "./types";

const CAPTION_LIMIT = 1024;

interface TgMessage {
  message_id: number;
  chat: { id: number; username?: string };
}

async function call<T>(c: Pick<Creds, "accessToken">, method: string, body: FormData | Record<string, unknown>): Promise<T> {
  const init: RequestInit =
    body instanceof FormData
      ? { method: "POST", body }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  const { data } = await apiFetch<{ ok: boolean; result: T }>(`https://api.telegram.org/bot${c.accessToken}/${method}`, init);
  return data.result;
}

const link = (msg: TgMessage | undefined) => (msg?.chat.username ? `https://t.me/${msg.chat.username}/${msg.message_id}` : undefined);

const kind = (m: LoadedMedia) => (isImage(m) && m.mime !== "image/gif" ? "photo" : isVideo(m) ? "video" : "document");

async function sendSingle(c: Creds, chatId: string, m: LoadedMedia, caption?: string): Promise<TgMessage> {
  const k = kind(m);
  const fd = new FormData();
  fd.append("chat_id", chatId);
  fd.append(k, toBlob(m), m.originalName);
  if (caption) fd.append("caption", caption);
  return call<TgMessage>(c, k === "photo" ? "sendPhoto" : k === "video" ? "sendVideo" : "sendDocument", fd);
}

export const telegram: PlatformAdapter = {
  id: "telegram",
  name: "Telegram",
  limits: { maxChars: 4096, maxImages: 10, video: true },
  connect: "token",
  guide: "বিনামূল্যে। Telegram-এ @BotFather থেকে বট বানিয়ে টোকেন নিন, বটকে চ্যানেলের Admin বানান। চ্যানেল হলে @channelusername, গ্রুপ হলে নম্বর আইডি দিন।",
  setup: () => ({ ok: true }),
  fields: [
    { key: "accessToken", label: "Bot token", secret: true, placeholder: "123456:ABC…" },
    { key: "chatId", label: "চ্যানেল / চ্যাট", placeholder: "@mychannel" },
  ],

  async verify(creds) {
    const chat = await call<{ id: number; title?: string; username?: string }>(creds, "getChat", { chat_id: creds.extra.chatId });
    return { name: chat.title || chat.username || creds.extra.chatId, remoteId: String(chat.id) };
  },

  envAccount() {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    return token && chatId ? { name: chatId, creds: { accessToken: token, extra: { chatId } } } : null;
  },

  async publish({ text, media }, ctx) {
    const c = ctx.creds;
    const chatId = c.extra.chatId;
    if (!chatId) throw new Error("চ্যানেল/চ্যাট দেওয়া নেই");
    const ref = (m: TgMessage | undefined) => (m ? `${m.chat.id}/${m.message_id}` : undefined);

    if (media.length === 0) {
      const msg = await call<TgMessage>(c, "sendMessage", { chat_id: chatId, text });
      return { url: link(msg), remoteId: ref(msg) };
    }

    // Caption fits under the media? Otherwise send the text as a separate message.
    const caption = text.length <= CAPTION_LIMIT ? text : undefined;
    const groupable = media.every((m) => kind(m) !== "document");
    let first: TgMessage | undefined;

    if (media.length === 1 || !groupable) {
      for (let i = 0; i < media.length; i++) {
        const msg = await sendSingle(c, chatId, media[i], i === 0 ? caption : undefined);
        first ??= msg;
      }
    } else {
      for (let start = 0; start < media.length; start += 10) {
        const chunk = media.slice(start, start + 10);
        const fd = new FormData();
        fd.append("chat_id", chatId);
        fd.append(
          "media",
          JSON.stringify(chunk.map((m, i) => ({ type: kind(m), media: `attach://file${i}`, ...(start === 0 && i === 0 && caption ? { caption } : {}) }))),
        );
        chunk.forEach((m, i) => fd.append(`file${i}`, toBlob(m), m.originalName));
        const msgs = await call<TgMessage[]>(c, "sendMediaGroup", fd);
        first ??= msgs[0];
      }
    }

    if (!caption && text.trim()) await call<TgMessage>(c, "sendMessage", { chat_id: chatId, text });
    return { url: link(first), remoteId: ref(first) };
  },
};
