// All ticket features. Each handler returns { response } to answer Discord right away and, for
// slower work, an optional `later` function that runs after the reply is sent (Discord needs an
// answer within 3 seconds).
import { discord, editReply, reply, displayName, P, MEMBER_ALLOW, I, R, EPHEMERAL } from "./discord.js";
import { buildTranscript } from "./transcript.js";
import { hasDatabase, saveSettings, settingsFor } from "./settings.js";
import { customize, menuEmoji, panelEmbed, toEmbed } from "./customize.js";

const OWNER_RE = /owner:(\d+)/;
const STAFF_RE = /staff:(\d+)/; // only in tickets whose type has its own staff role
const typeById = (cfg, id) => cfg.types.find((t) => t.id === id);

// Pass the ticket's channel to also count the staff role of its type.
const isStaff = (member, cfg, channel) => {
  const perms = BigInt(member?.permissions || "0");
  const roles = [cfg.staffRole, channel?.topic?.match(STAFF_RE)?.[1]].filter(Boolean);
  return roles.some((r) => member?.roles?.includes(r)) || (perms & (P.ADMINISTRATOR | P.MANAGE_GUILD)) !== 0n;
};

// The interaction usually includes the channel; fall back to asking Discord.
async function channelOf(i) {
  if (i.channel && i.channel.topic !== undefined) return i.channel;
  return discord(`/channels/${i.channel_id}`);
}
const ownerOf = (channel) => (channel?.topic || "").match(OWNER_RE)?.[1] || null;

// ---------------------------------------------------------------- router
export async function handle(i) {
  if (!i.guild_id) return { response: reply("Tickets only work inside a server.") };
  const user = i.member.user;
  if (i.type === I.COMMAND && i.data.name === "setup") return setup(i);

  const cfg = await settingsFor(i.guild_id);
  if (!cfg.ready) return { response: reply("I'm not set up in this server yet. Someone with **Manage Server** needs to run `/setup` first.") };

  if (i.type === I.COMMAND) {
    switch (i.data.name) {
      case "ticket-panel": return panel(i, cfg);
      case "customize": return customize(i, cfg);
      case "close": return closePrompt(i, cfg, user);
      case "add": return addOrRemove(i, cfg, user, true);
      case "remove": return addOrRemove(i, cfg, user, false);
    }
  }

  if (i.data.custom_id === "cz:post") return panel(i, cfg);
  if (i.data.custom_id?.startsWith("cz:")) return customize(i, cfg);

  if (i.type === I.COMPONENT) {
    switch (i.data.custom_id) {
      case "ticket:type": return pickType(i, cfg, user);
      case "ticket:open": return { response: openModal() }; // the button on older panels
      case "ticket:claim": return claim(i, cfg, user);
      case "ticket:close": return closePrompt(i, cfg, user);
      case "ticket:close-confirm": return closeConfirm(i, cfg, user);
      case "ticket:close-cancel": return { response: { type: R.UPDATE, data: { content: "Okay, the ticket stays open.", components: [] } } };
    }
  }

  // "ticket:modal" or "ticket:modal:<type id>"
  if (i.type === I.MODAL_SUBMIT && i.data.custom_id.startsWith("ticket:modal")) {
    const reason = i.data.components?.[0]?.components?.[0]?.value?.trim() || "No details given.";
    return createTicket(i, cfg, user, { type: typeById(cfg, i.data.custom_id.split(":")[2]), reason });
  }

  return { response: reply("I don't know that action. Try again, or ask staff.") };
}

// ---------------------------------------------------------------- /setup
function setup(i) {
  if ((BigInt(i.member.permissions || "0") & (P.ADMINISTRATOR | P.MANAGE_GUILD)) === 0n) return { response: reply("You need the **Manage Server** permission to run this.") };
  if (!hasDatabase()) return { response: reply("❌ `/setup` isn't available yet: the bot's owner still has to connect its database.") };
  const opt = (n) => i.data.options?.find((o) => o.name === n)?.value || "";
  const settings = { staffRole: opt("staff_role"), logChannel: opt("log_channel"), category: opt("category") };
  // @everyone has the same ID as the server. As the staff role it would show every ticket to everyone.
  if (!settings.staffRole || settings.staffRole === i.guild_id) return { response: reply("❌ Pick a real staff role, not @everyone.") };

  return {
    response: { type: R.DEFERRED, data: { flags: EPHEMERAL } },
    later: async () => {
      if (settings.logChannel) {
        // Posting here now proves that transcripts will arrive later.
        try {
          await discord(`/channels/${settings.logChannel}/messages`, { method: "POST", body: { content: "✅ Closed tickets and their transcripts will be posted here." } });
        } catch (e) {
          console.error(e);
          return editReply(i, `❌ Nothing was saved, because I can't post in <#${settings.logChannel}>. Allow my role **View Channel**, **Send Messages**, **Embed Links** and **Attach Files** there, then run \`/setup\` again.`);
        }
      }
      await saveSettings(i.guild_id, settings);
      return editReply(i, [
        "✅ **Saved!**",
        `- Staff role: <@&${settings.staffRole}>`,
        `- Log channel: ${settings.logChannel ? `<#${settings.logChannel}>` : "none, so transcripts aren't saved in this server"}`,
        `- Ticket category: ${settings.category ? `<#${settings.category}>` : "none"}`,
        "",
        ...(settings.logChannel ? ["⚠️ Transcripts contain private tickets, so make sure only staff can see the log channel."] : []),
        "Next, run `/ticket-panel` in the channel where members should open tickets.",
      ].join("\n"));
    },
  };
}

// ---------------------------------------------------------------- /ticket-panel
async function panel(i, cfg) {
  if (!isStaff(i.member, cfg)) return { response: reply("Only staff can post the ticket panel.") };
  const opt = (n) => i.data.options?.find((o) => o.name === n)?.value;
  try {
    // If one of the server's own emojis was deleted, Discord refuses the menu: post it without them.
    await postPanel(i, cfg, opt).catch((e) => (e.status === 400 ? postPanel(i, cfg, opt, true) : Promise.reject(e)));
  } catch (e) {
    if (e.status !== 403) throw e;
    return { response: reply("❌ I can't post in this channel. Allow my role **View Channel**, **Send Messages** and **Embed Links** here, then try again.") };
  }
  return { response: reply("✅ Ticket panel posted.") };
}

const postPanel = (i, cfg, opt, plainEmoji) =>
  discord(`/channels/${i.channel_id}/messages`, {
    method: "POST",
    body: {
      embeds: [panelEmbed(cfg, { title: opt("title"), message: opt("message") })],
      components: [{
        type: 1,
        components: [{
          type: 3,
          custom_id: "ticket:type",
          placeholder: "Choose a ticket type",
          options: cfg.types.map((t) => ({ label: t.label, value: t.id, description: t.description || undefined, emoji: menuEmoji(t.emoji, plainEmoji) })),
        }],
      }],
    },
  });

// ---------------------------------------------------------------- open
function pickType(i, cfg, user) {
  const type = typeById(cfg, i.data.values?.[0]);
  if (!type) return { response: reply("That ticket type no longer exists. Ask staff to post a new panel.") };
  return type.question ? { response: openModal(type) } : createTicket(i, cfg, user, { type });
}

const openModal = (type) => ({
  type: R.MODAL,
  data: {
    custom_id: type ? `ticket:modal:${type.id}` : "ticket:modal",
    title: (type?.label || "Open a ticket").slice(0, 45),
    components: [{
      type: 1,
      components: [{
        type: 4, custom_id: "reason", style: 2, label: type?.question || "What do you need help with?",
        min_length: 5, max_length: 1000, required: true,
      }],
    }],
  },
});

function createTicket(i, cfg, user, { type, reason }) {
  const staffRole = type?.staffRole || cfg.staffRole;
  return {
    response: { type: R.DEFERRED, data: { flags: EPHEMERAL } },
    later: async () => {
      const channels = await discord(`/guilds/${i.guild_id}/channels`);
      const open = channels.find((c) => c.type === 0 && ownerOf(c) === user.id);
      if (open) return editReply(i, `You already have an open ticket: <#${open.id}>`);

      const slug = (user.username || "user").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 80) || user.id;
      const allow = String(MEMBER_ALLOW);
      const overwrites = [
        { id: i.guild_id, type: 0, deny: String(P.VIEW_CHANNEL) },                       // @everyone can't see it
        { id: user.id, type: 1, allow },                                                   // the member who opened it
        { id: cfg.botId, type: 1, allow: String(MEMBER_ALLOW | P.MANAGE_CHANNELS | P.MANAGE_MESSAGES) },
      ];
      if (staffRole) overwrites.push({ id: staffRole, type: 0, allow: String(MEMBER_ALLOW | P.MANAGE_MESSAGES) });

      let ch;
      try {
        ch = await discord(`/guilds/${i.guild_id}/channels`, {
          method: "POST",
          reason: `Ticket opened by ${user.username}`,
          body: {
            name: `ticket-${slug}`,
            type: 0,
            parent_id: type?.category || cfg.category || undefined,
            topic: `Ticket for ${user.username} · owner:${user.id} · opened:${Math.floor(Date.now() / 1000)}${type?.staffRole ? ` · staff:${type.staffRole}` : ""}`,
            permission_overwrites: overwrites,
          },
        });
      } catch (e) {
        console.error(e);
        return editReply(i, e.code === 50013
          ? "❌ I'm missing permissions to create ticket channels. Ask an admin to give my role **Manage Channels** and **Manage Roles**."
          : "❌ Couldn't create your ticket. Please try again in a moment. If it keeps happening, ask an admin to check the role and category in `/setup` and `/customize`.");
      }

      await discord(`/channels/${ch.id}/messages`, {
        method: "POST",
        body: {
          content: `<@${user.id}>${staffRole ? ` <@&${staffRole}>` : ""}`,
          allowed_mentions: { users: [user.id], roles: staffRole ? [staffRole] : [] },
          embeds: [{
            title: "🎫 Ticket opened",
            description: `Thanks <@${user.id}>! Staff will be with you soon.${reason ? `\n\n**${type?.question || "What you need help with"}**\n>>> ${reason}` : ""}`,
            fields: type ? [{ name: "Type", value: type.label, inline: true }] : [],
            color: cfg.color,
            footer: { text: "Staff: press Claim to take this ticket · Close it when you're done" },
            timestamp: new Date().toISOString(),
          }],
          components: [ticketButtons()],
        },
      });
      // The type's own embeds go in a second message, so claiming (which edits the first) leaves them alone.
      if (type?.embeds?.length) {
        await discord(`/channels/${ch.id}/messages`, {
          method: "POST",
          body: {
            embeds: type.embeds.map((e) => toEmbed(e, cfg.color)),
          },
        }).catch((e) => console.error(`embeds for "${type.id}":`, e.message)); // the ticket still works without them
      }
      return editReply(i, `✅ Your ticket is open: <#${ch.id}>`);
    },
  };
}

const ticketButtons = (claimedBy) => ({
  type: 1,
  components: [
    { type: 2, style: claimedBy ? 2 : 1, label: claimedBy ? `Claimed by ${claimedBy}`.slice(0, 80) : "Claim", emoji: { name: "🙋" }, custom_id: "ticket:claim", disabled: !!claimedBy },
    { type: 2, style: 4, label: "Close", emoji: { name: "🔒" }, custom_id: "ticket:close" },
  ],
});

// ---------------------------------------------------------------- claim
async function claim(i, cfg, user) {
  if (!isStaff(i.member, cfg, await channelOf(i))) return { response: reply("Only staff can claim tickets.") };
  // Rebuild the embed from its known parts only (messages carry extra internal fields).
  const old = i.message.embeds?.[0] || {};
  const embed = {
    title: old.title, description: old.description, color: old.color, timestamp: old.timestamp,
    footer: old.footer?.text ? { text: old.footer.text } : undefined,
    fields: [...(old.fields || []).filter((f) => f.name !== "Claimed by").map(({ name, value, inline }) => ({ name, value, inline })),
      { name: "Claimed by", value: `<@${user.id}>`, inline: true }],
  };
  return { response: { type: R.UPDATE, data: { embeds: [embed], components: [ticketButtons(displayName(user))] } } };
}

// ---------------------------------------------------------------- close
async function closePrompt(i, cfg, user) {
  const channel = await channelOf(i);
  const owner = ownerOf(channel);
  if (!owner) return { response: reply("This isn't a ticket channel.") };
  if (owner !== user.id && !isStaff(i.member, cfg, channel)) return { response: reply("Only the ticket owner or staff can close this ticket.") };
  return {
    response: reply("Close this ticket? A transcript is saved and the channel is deleted.", {
      components: [{
        type: 1,
        components: [
          { type: 2, style: 4, label: "Close ticket", custom_id: "ticket:close-confirm" },
          { type: 2, style: 2, label: "Cancel", custom_id: "ticket:close-cancel" },
        ],
      }],
    }),
  };
}

async function closeConfirm(i, cfg, user) {
  const channel = await channelOf(i);
  const owner = ownerOf(channel);
  if (!owner) return { response: { type: R.UPDATE, data: { content: "This isn't a ticket channel.", components: [] } } };
  if (owner !== user.id && !isStaff(i.member, cfg, channel)) return { response: { type: R.UPDATE, data: { content: "Only the ticket owner or staff can close this ticket.", components: [] } } };

  return {
    response: { type: R.UPDATE, data: { content: "🔒 Closing the ticket…", components: [] } },
    later: async () => {
      const id = channel.id || i.channel_id;
      await discord(`/channels/${id}/messages`, {
        method: "POST",
        body: { content: `🔒 Ticket closed by <@${user.id}>. Saving the transcript, then this channel will be deleted.`, allowed_mentions: { parse: [] } },
      });

      const messages = await allMessages(id);
      const full = await discord(`/channels/${id}`);
      const guild = await discord(`/guilds/${i.guild_id}`).catch(() => null);
      const html = buildTranscript({ channel: full, guildName: guild?.name, messages, closedBy: displayName(user) });
      const file = { name: `transcript-${full.name}.html`, data: html, type: "text/html" };

      const intro = messages.find((m) => m.author.id === cfg.botId && m.embeds?.[0]?.title === "🎫 Ticket opened");
      const claimed = intro?.embeds[0].fields?.find((f) => f.name === "Claimed by")?.value;
      const type = intro?.embeds[0].fields?.find((f) => f.name === "Type")?.value;
      const reason = intro?.embeds[0].description?.split(">>> ")[1];
      const opened = full.topic?.match(/opened:(\d+)/)?.[1];
      const summary = {
        title: `Ticket closed · #${full.name}`,
        color: cfg.color,
        fields: [
          { name: "Opened by", value: `<@${owner}>`, inline: true },
          { name: "Closed by", value: `<@${user.id}>`, inline: true },
          { name: "Claimed by", value: claimed || "Nobody", inline: true },
          ...(type ? [{ name: "Type", value: type, inline: true }] : []),
          ...(opened ? [{ name: "Opened", value: `<t:${opened}:f>`, inline: true }] : []),
          { name: "Messages", value: String(messages.length), inline: true },
          ...(reason ? [{ name: "Reason", value: reason.slice(0, 1000) }] : []),
        ],
        timestamp: new Date().toISOString(),
      };

      if (cfg.logChannel) {
        await discord(`/channels/${cfg.logChannel}/messages`, { method: "POST", body: { embeds: [summary], allowed_mentions: { parse: [] } }, files: [file] })
          .catch((e) => console.error("log channel:", e.message));
      }
      if (cfg.dmTranscript) {
        try {
          const dm = await discord("/users/@me/channels", { method: "POST", body: { recipient_id: owner } });
          await discord(`/channels/${dm.id}/messages`, {
            method: "POST",
            body: { content: `Your ticket **#${full.name}**${guild?.name ? ` in **${guild.name}**` : ""} was closed. Here's a copy of the conversation.` },
            files: [file],
          });
        } catch { /* the member has DMs turned off: that's fine */ }
      }
      await discord(`/channels/${id}`, { method: "DELETE", reason: `Ticket closed by ${user.username}` });
    },
  };
}

// Reads up to 1000 messages, oldest first.
async function allMessages(channelId) {
  const out = [];
  let before = "";
  for (let page = 0; page < 10; page++) {
    const batch = await discord(`/channels/${channelId}/messages?limit=100${before ? `&before=${before}` : ""}`);
    out.push(...batch);
    if (batch.length < 100) break;
    before = batch[batch.length - 1].id;
  }
  return out.reverse();
}

// ---------------------------------------------------------------- /add and /remove
async function addOrRemove(i, cfg, user, add) {
  const channel = await channelOf(i);
  if (!isStaff(i.member, cfg, channel)) return { response: reply("Only staff can add or remove people.") };
  const owner = ownerOf(channel);
  if (!owner) return { response: reply("Use this inside a ticket channel.") };
  const target = i.data.options?.find((o) => o.name === "user")?.value;
  if (!target) return { response: reply("Pick a member.") };
  if (target === cfg.botId) return { response: reply("I'm always in the ticket 🙂") };
  if (!add && target === owner) return { response: reply("You can't remove the person who opened the ticket. Close it instead.") };

  const path = `/channels/${i.channel_id}/permissions/${target}`;
  if (add) await discord(path, { method: "PUT", body: { type: 1, allow: String(MEMBER_ALLOW) }, reason: `Added by ${user.username}` });
  else await discord(path, { method: "DELETE", reason: `Removed by ${user.username}` }).catch((e) => { if (e.status !== 404) throw e; });

  return {
    response: {
      type: R.MESSAGE,
      data: {
        content: add ? `➕ <@${target}> was added to this ticket by <@${user.id}>.` : `➖ <@${target}> was removed from this ticket by <@${user.id}>.`,
        allowed_mentions: { users: add ? [target] : [] },
      },
    },
  };
}
