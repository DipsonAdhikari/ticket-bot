// Each server's own settings: the staff role, log channel and category from /setup, and the
// panel and ticket types from /customize.
// They live in an Upstash Redis database. Connecting one in Vercel (Storage) adds its address and
// token to the environment variables by itself. Messages and transcripts are never stored there.
import { config, discord } from "./discord.js";
import { TICKET_TYPES } from "./ticket-types.js";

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
const customKey = (guildId) => `${key(guildId)}:custom`;

export const saveSettings = (guildId, { staffRole, logChannel, category }) =>
  redis("SET", key(guildId), JSON.stringify({ staffRole, logChannel, category }));

// What /customize changed: { types, panel, color, dmTranscript, ratings, maxOpen }, each only if changed. null resets it.
export const saveCustom = (guildId, custom) =>
  custom ? redis("SET", customKey(guildId), JSON.stringify(custom)) : redis("DEL", customKey(guildId));

// People who can't open tickets in a server.
const blockedKey = (guildId) => `${key(guildId)}:blocked`;
export const block = (guildId, userId) => redis("SADD", blockedKey(guildId), userId);
export const unblock = (guildId, userId) => redis("SREM", blockedKey(guildId), userId);
export const blockedUsers = (guildId) => redis("SMEMBERS", blockedKey(guildId));
export const isBlocked = async (guildId, userId) => hasDatabase() && (await redis("SISMEMBER", blockedKey(guildId), userId)) === 1;

// Counters for /stats: opened, closed, ratings, stars, and handled:<staff member's ID>.
const statsKey = (guildId) => `${key(guildId)}:stats`;
export async function count(guildId, name, by = 1) {
  if (!hasDatabase()) return;
  // A missed count must never break a ticket.
  await redis("HINCRBY", statsKey(guildId), name, by).catch((e) => console.error("stats:", e.message));
}
export async function readStats(guildId) {
  const flat = (await redis("HGETALL", statsKey(guildId))) || []; // [name, value, name, value, …]
  const stats = {};
  for (let n = 0; n < flat.length; n += 2) stats[flat[n]] = Number(flat[n + 1]);
  return stats;
}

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
  const [saved, customJson] = hasDatabase() ? await redis("MGET", key(guildId), customKey(guildId)) : [];
  const custom = customJson ? JSON.parse(customJson) : {};
  const env = { ...config(), types: TICKET_TYPES, panel: {}, ratings: true, maxOpen: 1, ...custom, custom };
  if (saved) return { ...env, staffRole: "", logChannel: "", category: "", ...JSON.parse(saved), ready: true };
  if ((await homeGuildId(env)) === guildId) return { ...env, ready: true };
  return { ...env, staffRole: "", logChannel: "", category: "", ready: false };
}
