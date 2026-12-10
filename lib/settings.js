// Each server's own settings (staff role, log channel, ticket category), saved by /setup.
// They live in an Upstash Redis database. Connecting one in Vercel (Storage) adds its address and
// token to the environment variables by itself. Only IDs are stored, never messages.
import { config, discord } from "./discord.js";

const dbUrl = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const dbToken = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
export const hasDatabase = () => Boolean(dbUrl() && dbToken());

async function redis(...command) {
  const r = await fetch(dbUrl(), {
    method: "POST",
    headers: { Authorization: `Bearer ${dbToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(2000), // Discord needs our answer within 3 seconds
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.error) throw new Error(`Database ${command[0]} -> ${r.status}: ${data.error || "no details"}`);
  return data.result;
}

const key = (guildId) => `ticket-bot:guild:${guildId}`;

export const saveSettings = (guildId, { staffRole, logChannel, category }) =>
  redis("SET", key(guildId), JSON.stringify({ staffRole, logChannel, category }));

// The STAFF_ROLE_ID, LOG_CHANNEL_ID and TICKET_CATEGORY_ID variables belong to one server only.
// Find out which, so another server's tickets and transcripts can never end up there.
let homeGuild;
async function homeGuildId(env) {
  if (process.env.GUILD_ID) return process.env.GUILD_ID;
  const channel = env.logChannel || env.category;
  if (!homeGuild && channel) homeGuild = (await discord(`/channels/${channel}`).catch(() => null))?.guild_id;
  return homeGuild;
}

// The settings to use in this server. `ready` is false until someone there runs /setup.
export async function settingsFor(guildId) {
  const env = config();
  const saved = hasDatabase() ? await redis("GET", key(guildId)) : null;
  if (saved) return { ...env, staffRole: "", logChannel: "", category: "", ...JSON.parse(saved), ready: true };
  if ((await homeGuildId(env)) === guildId) return { ...env, ready: true };
  return { ...env, staffRole: "", logChannel: "", category: "", ready: false };
}
