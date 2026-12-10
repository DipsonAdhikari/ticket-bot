// Tiny Discord REST helper (no discord.js needed: this bot only talks to Discord over HTTP).

export const API = "https://discord.com/api/v10";

// Permission bits used by the bot.
export const P = {
  ADMINISTRATOR: 1n << 3n,
  MANAGE_CHANNELS: 1n << 4n,
  MANAGE_GUILD: 1n << 5n,
  VIEW_CHANNEL: 1n << 10n,
  SEND_MESSAGES: 1n << 11n,
  MANAGE_MESSAGES: 1n << 13n,
  EMBED_LINKS: 1n << 14n,
  ATTACH_FILES: 1n << 15n,
  READ_MESSAGE_HISTORY: 1n << 16n,
  MANAGE_ROLES: 1n << 28n,
};

// What a ticket member (and staff) can do inside a ticket channel.
export const MEMBER_ALLOW = P.VIEW_CHANNEL | P.SEND_MESSAGES | P.READ_MESSAGE_HISTORY | P.ATTACH_FILES | P.EMBED_LINKS;

// Interaction + response type numbers from Discord's docs.
export const I = { PING: 1, COMMAND: 2, COMPONENT: 3, MODAL_SUBMIT: 5 };
export const R = { PONG: 1, MESSAGE: 4, DEFERRED: 5, UPDATE: 7, MODAL: 9 };
export const EPHEMERAL = 64;

export const config = () => ({
  token: process.env.DISCORD_TOKEN,
  appId: process.env.DISCORD_APP_ID,
  botId: process.env.BOT_USER_ID || process.env.DISCORD_APP_ID,
  staffRole: process.env.STAFF_ROLE_ID || "",
  category: process.env.TICKET_CATEGORY_ID || "",
  logChannel: process.env.LOG_CHANNEL_ID || "",
  dmTranscript: process.env.DM_TRANSCRIPT !== "false",
  color: parseInt((process.env.EMBED_COLOR || "f08a24").replace("#", ""), 16),
});

/**
 * Calls the Discord API. Retries on rate limits (429).
 * files: [{ name, data, type }] are sent as attachments alongside `body`.
 */
export async function discord(path, { method = "GET", body, files, reason } = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const init = {
      method,
      headers: { Authorization: `Bot ${process.env.DISCORD_TOKEN}`, "User-Agent": "DiscordBot (https://vercel.com, 1.0)" },
    };
    if (reason) init.headers["X-Audit-Log-Reason"] = encodeURIComponent(reason).slice(0, 500);
    if (files?.length) {
      const form = new FormData();
      form.append("payload_json", JSON.stringify(body || {}));
      files.forEach((f, n) => form.append(`files[${n}]`, new Blob([f.data], { type: f.type || "application/octet-stream" }), f.name));
      init.body = form;
    } else if (body !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }

    const r = await fetch(API + path, init);
    if (r.status === 429) {
      const d = await r.json().catch(() => ({}));
      await new Promise((ok) => setTimeout(ok, Math.min(5000, (d.retry_after || 1) * 1000)));
      continue;
    }
    if (r.status === 204) return null;
    const text = await r.text();
    if (!r.ok) {
      const err = new Error(`Discord ${method} ${path} -> ${r.status}: ${text.slice(0, 300)}`);
      err.status = r.status;
      try { err.code = JSON.parse(text).code; } catch {}
      throw err;
    }
    return text ? JSON.parse(text) : null;
  }
  throw Object.assign(new Error(`Discord ${method} ${path}: still rate limited`), { status: 429 });
}

// Edits the "Bot is thinking…" reply of a deferred interaction.
export const editReply = (i, data) =>
  discord(`/webhooks/${i.application_id}/${i.token}/messages/@original`, {
    method: "PATCH",
    body: typeof data === "string" ? { content: data, allowed_mentions: { parse: [] } } : data,
  });

export const reply = (content, extra = {}) => ({
  type: R.MESSAGE,
  data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] }, ...extra },
});

export const displayName = (u) => u?.global_name || u?.username || "Unknown";
