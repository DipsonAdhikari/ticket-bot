// Registers the slash commands with Discord. Run once, and again whenever you change them:
//   npm run register
// The commands are global, so they work in every server the bot is in.
// If GUILD_ID is set, older commands registered only in that server are removed, or they'd show up twice.

const { DISCORD_TOKEN, DISCORD_APP_ID, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !DISCORD_APP_ID) {
  console.error("Set DISCORD_TOKEN and DISCORD_APP_ID in .env first (see .env.example).");
  process.exit(1);
}

const MANAGE_GUILD = String(1 << 5);
const commands = [
  {
    name: "setup",
    description: "Choose the staff role, log channel and category for tickets in this server",
    default_member_permissions: MANAGE_GUILD,
    contexts: [0],
    options: [
      { type: 8, name: "staff_role", description: "The role that answers tickets", required: true },
      { type: 7, name: "log_channel", description: "Private channel for transcripts (leave out for none)", channel_types: [0] },
      { type: 7, name: "category", description: "Category for new tickets (leave out for none)", channel_types: [4] },
    ],
  },
  {
    name: "customize",
    description: "Change the panel, ticket types and their embeds in this server",
    default_member_permissions: MANAGE_GUILD,
    contexts: [0],
  },
  {
    name: "ticket-panel",
    description: "Post the 'Open a ticket' panel in this channel",
    default_member_permissions: MANAGE_GUILD,
    contexts: [0],
    options: [
      { type: 3, name: "title", description: "Panel title (optional)", max_length: 100 },
      { type: 3, name: "message", description: "Panel text (optional)", max_length: 1000 },
    ],
  },
  { name: "close", description: "Close this ticket (saves a transcript)", contexts: [0] },
  {
    name: "add",
    description: "Add a member to this ticket (staff)",
    contexts: [0],
    options: [{ type: 6, name: "user", description: "Who to add", required: true }],
  },
  {
    name: "remove",
    description: "Remove a member from this ticket (staff)",
    contexts: [0],
    options: [{ type: 6, name: "user", description: "Who to remove", required: true }],
  },
  {
    name: "rename",
    description: "Rename this ticket (staff)",
    contexts: [0],
    options: [{ type: 3, name: "name", description: "The new channel name", required: true, max_length: 100 }],
  },
  {
    name: "blacklist",
    description: "Choose who can't open tickets (staff)",
    contexts: [0],
    options: [
      { type: 1, name: "add", description: "Stop someone from opening tickets", options: [{ type: 6, name: "user", description: "Who to block", required: true }] },
      { type: 1, name: "remove", description: "Let someone open tickets again", options: [{ type: 6, name: "user", description: "Who to unblock", required: true }] },
      { type: 1, name: "list", description: "See who can't open tickets" },
    ],
  },
  { name: "stats", description: "See ticket numbers, ratings and top staff (staff)", contexts: [0] },
];

const app = `https://discord.com/api/v10/applications/${DISCORD_APP_ID}`;
async function put(url, body) {
  const r = await fetch(url, {
    method: "PUT",
    headers: { Authorization: `Bot ${DISCORD_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (r.ok) return data;
  console.error("Discord said no:", r.status, JSON.stringify(data, null, 2));
  process.exit(1);
}

const data = await put(`${app}/commands`, commands);
if (GUILD_ID) await put(`${app}/guilds/${GUILD_ID}/commands`, []);
console.log(`Registered ${data.length} commands for every server: ${data.map((c) => "/" + c.name).join(", ")}`);
