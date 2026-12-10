// Turns a ticket's messages into a standalone HTML page that looks like a Discord chat.

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const avatar = (u) =>
  u.avatar
    ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64`
    : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(u.id) >> 22n) % 6n)}.png`;

const name = (u) => u.global_name || u.username || "Unknown";

// Very small Discord-markdown renderer: enough for a readable transcript.
function format(text, users) {
  let t = esc(text);
  t = t.replace(/```(?:\w+\n)?([\s\S]*?)```/g, "<pre>$1</pre>");
  t = t.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  t = t.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  t = t.replace(/\*([^*\n]+)\*/g, "<i>$1</i>");
  t = t.replace(/__([^_]+)__/g, "<u>$1</u>");
  t = t.replace(/~~([^~]+)~~/g, "<s>$1</s>");
  t = t.replace(/&lt;@!?(\d+)&gt;/g, (_, id) => `<span class="men">@${esc(users.get(id) || "user")}</span>`);
  t = t.replace(/&lt;@&amp;(\d+)&gt;/g, '<span class="men">@role</span>');
  t = t.replace(/&lt;#(\d+)&gt;/g, '<span class="men">#channel</span>');
  t = t.replace(/&lt;t:(\d+)(?::\w)?&gt;/g, (_, s) => new Date(Number(s) * 1000).toUTCString());
  t = t.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  t = t.replace(/^&gt;&gt;&gt; ([\s\S]*)$/m, '<blockquote>$1</blockquote>');
  t = t.replace(/^&gt; (.*)$/gm, "<blockquote>$1</blockquote>");
  return t.replace(/\n/g, "<br>");
}

export function buildTranscript({ channel, guildName, messages, closedBy, closedAt = new Date() }) {
  const users = new Map(messages.map((m) => [m.author.id, name(m.author)]));
  const rows = messages
    .map((m) => {
      const when = new Date(m.timestamp);
      const files = (m.attachments || [])
        .map((a) =>
          /^image\//.test(a.content_type || "")
            ? `<a href="${esc(a.url)}" target="_blank" rel="noopener"><img class="att" src="${esc(a.url)}" alt="${esc(a.filename)}"></a>`
            : `<a class="file" href="${esc(a.url)}" target="_blank" rel="noopener">📎 ${esc(a.filename)}</a>`
        )
        .join("");
      const embeds = (m.embeds || [])
        .map(
          (e) => `<div class="embed" style="border-color:#${(e.color ?? 0x4f545c).toString(16).padStart(6, "0")}">
            ${e.title ? `<b>${esc(e.title)}</b>` : ""}${e.description ? `<div>${format(e.description, users)}</div>` : ""}
            ${(e.fields || []).map((f) => `<div class="fld"><b>${esc(f.name)}</b><div>${format(f.value, users)}</div></div>`).join("")}
          </div>`
        )
        .join("");
      return `<div class="msg">
        <img class="av" src="${esc(avatar(m.author))}" alt="">
        <div class="body">
          <div class="head"><b>${esc(name(m.author))}</b>${m.author.bot ? '<span class="bot">BOT</span>' : ""}<time datetime="${when.toISOString()}">${esc(when.toUTCString())}</time></div>
          ${m.content ? `<div class="txt">${format(m.content, users)}</div>` : ""}${files}${embeds}
        </div>
      </div>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Transcript · #${esc(channel.name)}</title>
<style>
  body{margin:0;background:#313338;color:#dbdee1;font:15px/1.4 "gg sans","Segoe UI",system-ui,sans-serif}
  header{padding:20px 24px;background:#2b2d31;border-bottom:1px solid #1f2023}
  header h1{margin:0 0 4px;font-size:20px;color:#f2f3f5} header p{margin:0;color:#949ba4;font-size:13px}
  main{padding:12px 0 40px}
  .msg{display:flex;gap:14px;padding:8px 24px} .msg:hover{background:#2e3035}
  .av{width:40px;height:40px;border-radius:50%;flex:none}
  .body{min-width:0;flex:1}
  .head{display:flex;align-items:center;gap:8px;flex-wrap:wrap} .head b{color:#f2f3f5}
  .bot{background:#5865f2;color:#fff;font-size:10px;font-weight:700;padding:1px 5px;border-radius:4px}
  time{color:#949ba4;font-size:12px}
  .txt{white-space:normal;word-wrap:break-word;margin-top:2px}
  code{background:#2b2d31;padding:1px 4px;border-radius:4px;font-size:13px} pre{background:#2b2d31;padding:8px;border-radius:6px;white-space:pre-wrap}
  blockquote{margin:2px 0;padding-left:10px;border-left:4px solid #4e5058}
  .men{background:rgba(88,101,242,.3);color:#c9cdfb;padding:0 2px;border-radius:3px}
  a{color:#00a8fc}
  .att{display:block;max-width:min(400px,100%);max-height:300px;border-radius:8px;margin-top:6px}
  .file{display:inline-block;margin-top:6px;padding:8px 12px;background:#2b2d31;border-radius:8px;text-decoration:none}
  .embed{margin-top:6px;max-width:520px;background:#2b2d31;border-left:4px solid;border-radius:4px;padding:10px 12px}
  .embed .fld{margin-top:8px} .embed .fld b{font-size:13px}
</style></head>
<body>
<header>
  <h1>#${esc(channel.name)}</h1>
  <p>${esc(guildName || "")} · ${messages.length} messages · closed by ${esc(closedBy || "unknown")} on ${esc(closedAt.toUTCString())}</p>
</header>
<main>
${rows || '<p style="padding:0 24px;color:#949ba4">No messages.</p>'}
</main>
</body></html>`;
}
