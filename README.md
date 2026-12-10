# Ticket Bot

A Discord ticket bot that runs **for free on Vercel**. There's no always-on server: Discord sends every button click and slash command to the bot's web address, and the bot answers.

## Features
- **Works in many servers:** each one picks its own staff role, log channel and category with `/setup`.
- **Ticket panel:** staff post a message with a dropdown of ticket types.
- **`/customize`:** each server edits its own panel, ticket types, embeds, colour, and the staff role and category of each type, with a live preview.
- **Private channels:** members pick a type, and the bot creates a channel that only they and the staff can see.
- **A ticket limit:** one open ticket per member, or up to five if you change it in `/customize`.
- **`/blacklist`:** stop certain people from opening tickets.
- **🙋 Claim:** a staff member takes the ticket, and everyone can see who's handling it. **Unclaim** hands it back.
- **🔒 Close** (with a confirm step): the bot saves an **HTML transcript** that looks like Discord, posts a summary and the transcript in your log channel, DMs a copy to the member, then deletes the channel.
- **`/add` and `/remove`:** bring other members into a ticket, or take them out.
- **`/close`:** works as well as the button. You can give a reason, which the member sees too.
- **Star ratings:** members can rate the help they got, in the same DM as their transcript.
- **`/stats`:** tickets opened and closed, the average rating, and who handles the most.
- **`/rename`:** give a ticket channel a clearer name.

## How it works
```
Member clicks a button ──► Discord ──POST──► https://your-bot.vercel.app/api/interactions
                                                  │ checks Discord's signature
                                                  │ answers within 3 seconds
                                                  └─ slow work (channels, transcripts) keeps running after the answer
```

| File | What it does |
|---|---|
| `api/interactions.js` | The web address Discord calls. It checks the signature and passes the request on. |
| `lib/tickets.js` | All the ticket features: panel, open, claim, close, add and remove. |
| `lib/ticket-types.js` | The original ticket types that every server starts with. |
| `lib/customize.js` | The `/customize` editor. |
| `lib/settings.js` | Saves and loads each server's settings. |
| `lib/discord.js` | A small helper for Discord's REST API, plus the settings. |
| `lib/transcript.js` | Builds the HTML transcript. |
| `scripts/register-commands.js` | Tells Discord about the slash commands. |

## Setup (about 15 minutes)

### 1. Create the bot
1. Go to <https://discord.com/developers/applications>, click **New Application**, and name it.
2. On the **General Information** page, copy the **Application ID** and the **Public Key**.
3. On the **Bot** page, click **Reset Token** and copy the token. It's a password: never share it or commit it. You don't need any "Privileged Gateway Intents".

### 2. Invite it to your server
Open this link, replacing `YOUR_APP_ID` with your Application ID:
```
https://discord.com/oauth2/authorize?client_id=YOUR_APP_ID&scope=bot+applications.commands&permissions=268561424
```
That gives the bot: Manage Channels, Manage Roles, View Channels, Send Messages, Manage Messages, Embed Links, Attach Files and Read Message History.

### 3. Deploy to Vercel
1. Put this folder in its own GitHub repo.
2. On Vercel, click **Add New → Project**, import the repo, and deploy.
3. Under **Settings → Environment Variables**, add the values below, then **redeploy**.

| Name | Required | Value |
|---|---|---|
| `DISCORD_APP_ID` | ✅ | Application ID |
| `DISCORD_PUBLIC_KEY` | ✅ | Public Key |
| `DISCORD_TOKEN` | ✅ | Bot token (secret) |
| `STAFF_ROLE_ID` | recommended | The role that sees every ticket and can claim, add and remove |
| `LOG_CHANNEL_ID` | recommended | The channel that gets a summary and transcript of each closed ticket |
| `TICKET_CATEGORY_ID` | optional | The category new tickets go into |
| `DM_TRANSCRIPT` | optional | `false` turns off DMing transcripts (it's on by default) |
| `EMBED_COLOR` | optional | Hex colour, for example `f08a24` |

To copy an ID, turn on Discord **Settings → Advanced → Developer Mode**, then right-click a role, channel or category and choose **Copy ID**.

To let other servers use the bot, it needs a database for their settings: in your Vercel project, open **Storage**, create an **Upstash Redis** database (there's a free plan), connect it to the project, then **redeploy**. The three ID variables above only apply to your own server.

### 4. Connect Discord to the bot
1. In the Developer Portal, on **General Information**, set the **Interactions Endpoint URL** to:
   `https://YOUR-PROJECT.vercel.app/api/interactions`
2. Click **Save**. Discord tests the URL right away. If it saves, the bot is working.

### 5. Register the slash commands (run on your PC once)
```bash
cp .env.example .env     # then fill in DISCORD_APP_ID, DISCORD_TOKEN and GUILD_ID
npm install
npm run register
```
The commands work in every server the bot is in.

### 6. Use it
1. In your support channel, run `/ticket-panel`. You can add a custom `title` and `message`.
2. Members choose a ticket type.

### 7. Share it with other servers
Send people the invite link from step 2. In their server, someone with **Manage Server** runs `/setup`, then `/customize` to change the ticket types, then `/ticket-panel`.

Make sure the bot's role can see and post in the panel channel and the log channel.

## Troubleshooting
- **"Interactions Endpoint URL could not be verified":** check `DISCORD_PUBLIC_KEY` in Vercel and redeploy.
- **"I'm missing permissions":** give the bot's role **Manage Channels** and **Manage Roles**. If you use a category, also check that the category doesn't deny the bot.
- **Errors in general:** look in Vercel → your project → **Logs**.

## Safety
- The token lives only in Vercel and your local `.env`, which `.gitignore` keeps out of git. If the token ever leaks, press **Reset Token**.
- Every request is checked against Discord's signature, so nobody can pretend to be Discord.
- Tickets are private: the channel denies `@everyone` and only allows the member, the staff role and the bot.
