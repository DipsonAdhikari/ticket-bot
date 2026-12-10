// /customize: a private editor where a server's managers change their own panel and ticket types.
// Every button, menu and form here has a custom_id of "cz:<action>:<type id>:<box number>".
import { discord, reply, P, I, R, EPHEMERAL } from "./discord.js";
import { hasDatabase, saveCustom } from "./settings.js";

const MAX_TYPES = 25;        // Discord's limit for a dropdown
const MAX_BOXES = 5;
const MAX_OPEN = 5;          // open tickets per member
const MAX_TITLE = 200;
const MAX_TEXT = 5900;       // all boxes in one message together (Discord allows 6000)

// ---------------------------------------------------------------- shared with tickets.js
export const toEmbed = (e, color) => ({
  title: e.title || undefined,
  description: e.description || undefined,
  color,
  image: e.image ? { url: e.image } : undefined,
  thumbnail: e.thumbnail ? { url: e.thumbnail } : undefined,
});

export const panelEmbed = (cfg, { title, message } = {}) =>
  toEmbed({
    ...cfg.panel,
    title: title || cfg.panel.title || "🎫 Need help?",
    description: message || cfg.panel.description || "Pick an option below to open a private ticket with our staff.\nWe'll get back to you as soon as we can.",
  }, cfg.color);

const CUSTOM_EMOJI = /^<(a?):(\w+):(\d+)>$/;
// The emoji in the form the dropdown needs. Set `plain` to leave out a server's own emojis.
export function menuEmoji(emoji, plain = false) {
  const own = (emoji || "").match(CUSTOM_EMOJI);
  if (own) return plain ? undefined : { name: own[2], id: own[3], animated: own[1] === "a" };
  return emoji ? { name: emoji } : undefined;
}

// ---------------------------------------------------------------- checking what people type
const RGI = new RegExp("^\\p{RGI_Emoji}$", "v");
async function cleanEmoji(text, guildId, warnings) {
  if (!text) return "";
  const own = text.match(CUSTOM_EMOJI);
  if (own) {
    const found = await discord(`/guilds/${guildId}/emojis/${own[3]}`).catch(() => null);
    if (found) return text;
  } else {
    const match = [text, `${text}\uFE0F`].find((t) => RGI.test(t));
    if (match) return match;
  }
  warnings.push("The emoji wasn't saved. Use one normal emoji, like 🎉, or an emoji from this server.");
  return "";
}

function cleanLink(text, name, warnings) {
  if (!text) return "";
  try {
    const url = new URL(text);
    if (url.protocol === "https:" && url.hostname.includes(".")) return url.href;
  } catch { /* not a link */ }
  warnings.push(`The ${name} wasn't saved. It needs a direct link that starts with https://`);
  return "";
}

// ---------------------------------------------------------------- building blocks
const button = (custom_id, label, emoji, style = 2, disabled = false) => ({ type: 2, style, label, emoji: { name: emoji }, custom_id, disabled });
const row = (...components) => ({ type: 1, components });
const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const input = (custom_id, label, value, max_length, { long = false, required = false, placeholder } = {}) =>
  row({ type: 4, custom_id, label, style: long ? 2 : 1, value: value || undefined, max_length, required, placeholder });
const modal = (custom_id, title, ...components) => ({ type: R.MODAL, data: { custom_id, title: cut(title, 45), components } });

const nameOf = (t) => (t.emoji && !CUSTOM_EMOJI.test(t.emoji) ? `${t.emoji} ${t.label}` : t.label);
const textSize = (boxes) => boxes.reduce((n, b) => n + (b.title || "").length + (b.description || "").length, 0);
const withWarnings = (text, warnings) => [...warnings.map((w) => `⚠️ ${w}`), text].join("\n");

// ---------------------------------------------------------------- screens
function homeScreen(cfg, warnings = []) {
  return {
    content: withWarnings("## Customize your tickets\nThis is your panel. Choose a ticket type to edit it, or use the buttons. Changes save right away.\n-# If you change the panel or the menu, post the panel again and delete the old one.", warnings),
    embeds: [panelEmbed(cfg)],
    components: [
      row({
        type: 3, custom_id: "cz:type", placeholder: "Edit a ticket type…",
        options: cfg.types.map((t) => ({ label: cut(nameOf(t), 100), value: t.id, description: t.description ? cut(t.description, 100) : undefined })),
      }),
      row(
        button("cz:new", "Add type", "➕", 3, cfg.types.length >= MAX_TYPES),
        button("cz:panel", "Panel & colour", "🎨"),
        button("cz:dm", `DM transcripts: ${cfg.dmTranscript ? "on" : "off"}`, "📨"),
        button("cz:post", "Post panel here", "📤", 1),
        button("cz:reset", "Reset", "↩️", 4),
      ),
      row(
        button("cz:limit", `Open tickets per member: ${cfg.maxOpen}`, "🔢"),
        // Members are asked to rate in the same DM as their transcript.
        button("cz:ratings", cfg.dmTranscript ? `Ratings: ${cfg.ratings ? "on" : "off"}` : "Ratings need DM transcripts", "⭐", 2, !cfg.dmTranscript),
      ),
    ],
  };
}

function typeScreen(cfg, t, warnings = []) {
  const boxes = t.embeds || [];
  const canAdd = boxes.length < MAX_BOXES && textSize(boxes) + MAX_TITLE + 100 <= MAX_TEXT;
  const options = boxes.map((b, n) => ({
    label: `Edit box ${n + 1}`,
    value: String(n),
    description: cut((b.title || b.description || "Picture only").replace(/\s+/g, " "), 100),
  }));
  if (canAdd) options.push({ label: "Add a box", value: String(boxes.length), emoji: { name: "➕" } });
  return {
    content: withWarnings([
      `## ${nameOf(t)}`,
      `- Staff role: ${t.staffRole ? `<@&${t.staffRole}>` : cfg.staffRole ? `<@&${cfg.staffRole}> (main)` : "none"}`,
      `- Category: ${t.category ? `<#${t.category}>` : cfg.category ? `<#${cfg.category}> (main)` : "none"}`,
      `- Asks first: ${t.question || "nothing, the ticket opens right away"}`,
      boxes.length ? "Members see these boxes in the ticket:" : "This type has no boxes yet.",
    ].join("\n"), warnings),
    embeds: boxes.map((b) => toEmbed(b, cfg.color)),
    components: [
      row({ type: 3, custom_id: `cz:box:${t.id}`, placeholder: "Edit or add a box…", options }),
      row({ type: 6, custom_id: `cz:role:${t.id}`, placeholder: "Give this type its own staff role…" }),
      row({ type: 8, custom_id: `cz:category:${t.id}`, placeholder: "Give this type its own category…", channel_types: [4] }),
      row(
        button(`cz:name:${t.id}`, "Name & question", "✏️"),
        button(`cz:up:${t.id}`, "Move up", "⬆️", 2, cfg.types[0].id === t.id),
        button(`cz:main:${t.id}`, "Use main role & category", "🔄", 2, !t.staffRole && !t.category),
        button(`cz:delete:${t.id}`, "Delete", "🗑️", 4, cfg.types.length === 1),
        button("cz:home", "Back", "◀️"),
      ),
    ],
  };
}

const confirmScreen = (content, yesId, yesLabel, backId) => ({
  content, embeds: [], components: [row(button(yesId, yesLabel, "🗑️", 4), button(backId, "Cancel", "◀️"))],
});

// ---------------------------------------------------------------- forms
const nameForm = (t) => modal(t ? `cz:name:${t.id}` : "cz:new", t ? `Edit ${t.label}` : "New ticket type",
  input("label", "Name", t?.label, 80, { required: true, placeholder: "Report a member" }),
  input("description", "Small text under the name", t?.description, 100, { placeholder: "Tell us about someone breaking the rules." }),
  input("emoji", "Emoji", t?.emoji, 80, { placeholder: "🎉" }),
  input("question", "Question to ask first (empty = skip)", t?.question, 45, { placeholder: "What happened?" }));

function boxForm(t, n) {
  const box = t.embeds?.[n];
  // Limit the fields to the space the other boxes leave, but always fit what's already there.
  const room = MAX_TEXT - textSize((t.embeds || []).filter((_, k) => k !== n));
  const maxText = Math.max(Math.min(4000, room - MAX_TITLE), box?.description?.length || 0);
  const maxTitle = Math.max(1, Math.min(MAX_TITLE, room - maxText));
  return modal(`cz:box:${t.id}:${n}`, box ? `Box ${n + 1} (clear everything to delete)` : "New box",
    input("title", "Title", box?.title, maxTitle),
    input("description", "Text", box?.description, maxText, { long: true, placeholder: "**bold**, and start a line with - for a bullet" }),
    input("image", "Big picture link", box?.image, 1000, { placeholder: "https://…/banner.png" }),
    input("thumbnail", "Small picture link", box?.thumbnail, 1000, { placeholder: "https://…/logo.png" }));
}

const panelForm = (cfg) => modal("cz:panel", "Panel & colour",
  input("title", "Panel title", cfg.panel.title, MAX_TITLE, { placeholder: "🎫 Need help?" }),
  input("description", "Panel text", cfg.panel.description, 4000, { long: true }),
  input("image", "Big picture link", cfg.panel.image, 1000, { placeholder: "https://…/banner.png" }),
  input("thumbnail", "Small picture link", cfg.panel.thumbnail, 1000, { placeholder: "https://…/logo.png" }),
  input("color", "Colour of every box (hex code)", cfg.color.toString(16).padStart(6, "0"), 7, { placeholder: "f08a24" }));

// ---------------------------------------------------------------- handler
const canManage = (member) => (BigInt(member?.permissions || "0") & (P.ADMINISTRATOR | P.MANAGE_GUILD)) !== 0n;

export async function customize(i, cfg) {
  if (!canManage(i.member)) return { response: reply("You need the **Manage Server** permission to customize tickets.") };
  if (!hasDatabase()) return { response: reply("❌ `/customize` isn't available yet: the bot's owner still has to connect its database.") };
  if (i.type === I.COMMAND) return { response: { type: R.MESSAGE, data: { ...homeScreen(cfg), flags: EPHEMERAL, allowed_mentions: { parse: [] } } } };

  const show = (screen) => ({ response: { type: R.UPDATE, data: { ...screen, allowed_mentions: { parse: [] } } } });
  // Saves only what this server changed, and updates cfg so the next screen shows it.
  const save = async (changes) => {
    cfg.custom = { ...cfg.custom, ...changes };
    await saveCustom(i.guild_id, cfg.custom);
    Object.assign(cfg, changes);
  };
  const saveType = (t) => save({ types: cfg.types.map((old) => (old.id === t.id ? t : old)) });

  const [, action, typeId, boxNumber] = i.data.custom_id.split(":");
  const submitted = i.type === I.MODAL_SUBMIT;
  const form = submitted ? Object.fromEntries(i.data.components.map((r) => [r.components[0].custom_id, (r.components[0].value || "").trim()])) : {};
  const picked = i.data.values?.[0];
  const warnings = [];

  // ---- the whole server
  switch (action) {
    case "home": return show(homeScreen(cfg));
    case "dm":
      await save({ dmTranscript: !cfg.dmTranscript });
      return show(homeScreen(cfg));
    case "limit":
      await save({ maxOpen: (cfg.maxOpen % MAX_OPEN) + 1 });
      return show(homeScreen(cfg));
    case "ratings":
      await save({ ratings: !cfg.ratings });
      return show(homeScreen(cfg));
    case "reset": return show(confirmScreen("## Reset everything?\nThis deletes all your changes to the panel and ticket types, and brings back the original ones. Your `/setup` choices stay.", "cz:reset-yes", "Reset everything", "cz:home"));
    case "reset-yes":
      await saveCustom(i.guild_id, null);
      return show({ content: "✅ Everything is back to the original. Run `/customize` to start again.", embeds: [], components: [] });
    case "panel": {
      if (!submitted) return { response: panelForm(cfg) };
      const { title, description } = form;
      const panel = { title, description, image: cleanLink(form.image, "big picture", warnings), thumbnail: cleanLink(form.thumbnail, "small picture", warnings) };
      const hex = form.color.replace("#", "");
      const changes = { panel };
      if (/^[0-9a-f]{6}$/i.test(hex)) changes.color = parseInt(hex, 16);
      else if (hex) warnings.push("The colour wasn't changed. Use a 6-character hex code, like f08a24.");
      await save(changes);
      return show(homeScreen(cfg, warnings));
    }
    case "new": {
      if (cfg.types.length >= MAX_TYPES) return show(homeScreen(cfg, [`You can have up to ${MAX_TYPES} ticket types.`]));
      if (!submitted) return { response: nameForm() };
      const t = { id: crypto.randomUUID().slice(0, 8), ...form, emoji: await cleanEmoji(form.emoji, i.guild_id, warnings), embeds: [] };
      await save({ types: [...cfg.types, t] });
      return show(typeScreen(cfg, t, warnings));
    }
  }

  // ---- one ticket type
  const at = cfg.types.findIndex((t) => t.id === (action === "type" ? picked : typeId));
  if (at < 0) return show(homeScreen(cfg, ["That ticket type no longer exists."]));
  const t = { ...cfg.types[at], embeds: [...(cfg.types[at].embeds || [])] };

  switch (action) {
    case "type": return show(typeScreen(cfg, t));
    case "name":
      if (!submitted) return { response: nameForm(t) };
      Object.assign(t, form, { emoji: await cleanEmoji(form.emoji, i.guild_id, warnings) });
      break;
    case "box": {
      if (!submitted) return { response: boxForm(t, Math.min(Number(picked), t.embeds.length)) };
      const n = Math.min(Number(boxNumber), t.embeds.length);
      const box = { title: form.title, description: form.description, image: cleanLink(form.image, "big picture", warnings), thumbnail: cleanLink(form.thumbnail, "small picture", warnings) };
      const empty = !Object.values(box).some(Boolean);
      // Two people editing at once could add up to more than Discord allows.
      const boxes = t.embeds.toSpliced(n, 1, ...(empty ? [] : [box]));
      if (boxes.length > MAX_BOXES || textSize(boxes) > MAX_TEXT) return show(typeScreen(cfg, t, ["That box wasn't saved, because this ticket type has too much text."]));
      // A bad link alone shouldn't delete a box that was already there.
      if (empty && warnings.length) return show(typeScreen(cfg, t, warnings));
      t.embeds = boxes;
      break;
    }
    case "role":
      // @everyone has the same ID as the server, and would show these tickets to everyone.
      if (picked === i.guild_id) return show(typeScreen(cfg, t, ["Pick a real staff role, not @everyone."]));
      t.staffRole = picked;
      break;
    case "category": t.category = picked; break;
    case "main": delete t.staffRole; delete t.category; break;
    case "up": {
      const types = [...cfg.types];
      if (at > 0) [types[at - 1], types[at]] = [types[at], types[at - 1]];
      await save({ types });
      return show(typeScreen(cfg, t));
    }
    case "delete": return show(confirmScreen(`## Delete ${nameOf(t)}?\nTickets that are already open stay open.`, `cz:delete-yes:${t.id}`, "Delete type", `cz:open:${t.id}`));
    case "delete-yes":
      if (cfg.types.length > 1) await save({ types: cfg.types.filter((x) => x.id !== t.id) });
      return show(homeScreen(cfg));
    default: return show(typeScreen(cfg, t));
  }
  await saveType(t);
  return show(typeScreen(cfg, t, warnings));
}
