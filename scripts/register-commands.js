// Registers the slash commands with Discord. Run once, and again whenever you change them:
//   npm run register
// With GUILD_ID set, commands appear in that server instantly. Without it they're global
// (every server the bot is in), which can take a little while to show up.

const { DISCORD_TOKEN, DISCORD_APP_ID, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !DISCORD_APP_ID) {
  console.error("Set DISCORD_TOKEN and DISCORD_APP_ID in .env first (see .env.example).");
  process.exit(1);
}

const MANAGE_GUILD = String(1 << 5);
const commands = [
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
];

const url = GUILD_ID
  ? `https://discord.com/api/v10/applications/${DISCORD_APP_ID}/guilds/${GUILD_ID}/commands`
  : `https://discord.com/api/v10/applications/${DISCORD_APP_ID}/commands`;

const r = await fetch(url, {
  method: "PUT",
  headers: { Authorization: `Bot ${DISCORD_TOKEN}`, "Content-Type": "application/json" },
  body: JSON.stringify(commands),
});
const data = await r.json();
if (!r.ok) {
  console.error("Discord said no:", r.status, JSON.stringify(data, null, 2));
  process.exit(1);
}
console.log(`Registered ${data.length} commands ${GUILD_ID ? "in your server" : "globally"}: ${data.map((c) => "/" + c.name).join(", ")}`);
