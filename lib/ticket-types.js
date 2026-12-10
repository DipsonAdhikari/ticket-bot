// The ticket types in the panel's dropdown, and the embeds each one posts in its ticket.
// This is the only file you need to edit to change them. Afterwards: git add, commit, push.
//
// Each type has:
//   id           a short unique name with no spaces (members never see it)
//   label        the name in the dropdown
//   description  the small grey text under it (max 100 characters)
//   emoji        a normal emoji
//   question     optional: asks this in a pop-up form first (max 45 characters). Leave it out to skip the form.
//   embeds       the boxes posted in the ticket (max 10). Each can have: title, description, image, thumbnail
//
// image = big picture, thumbnail = small picture in the top right. Both need a direct https:// link.
// Inside a description: **bold**, "- " starts a bullet, <#CHANNEL_ID> links a channel.
export const TICKET_TYPES = [
  {
    id: "fwa-clan",
    label: "FWA Clan",
    description: "Apply to join one of our FWA clans.",
    emoji: "🏰",
    embeds: [
      // A banner on its own. Remove the // and put your picture's link in to use it.
      // { image: "https://example.com/banner.png" },
      {
        title: "Please send the following information:",
        description: [
          "- Your player tag (example: #ABC123)",
          "- A screenshot of your FWA base as your **active war base**",
          "- How long do you plan to stay in our FWA clans?",
          "- What is your war weight?",
          "- Do you plan to take part in our CWLs?",
        ].join("\n"),
        // thumbnail: "https://example.com/logo.png",
      },
      {
        title: "Blacklist match preference",
        description: [
          "When we match a blacklisted clan, what should we expect from you?",
          "",
          "**A:** I'll switch to a war base and attack seriously.",
          "**B:** I'll help if I'm around.",
          "**C:** I'd rather not worry about blacklist matches.",
        ].join("\n"),
      },
    ],
  },
  {
    id: "fwa-rep",
    label: "FWA Representative",
    description: "Apply to become an FWA representative.",
    emoji: "💎",
    embeds: [
      {
        title: "FWA Representative application",
        description: [
          "- Your player tag",
          "- Which clan do you want to represent?",
          "- What experience do you have with FWA?",
          "- What is your time zone, and when are you usually online?",
        ].join("\n"),
      },
    ],
  },
  {
    id: "staff",
    label: "Staff",
    description: "Apply for a staff position.",
    emoji: "🛡️",
    embeds: [
      {
        title: "Staff application",
        description: [
          "- Which position are you applying for?",
          "- Have you been staff in another server?",
          "- Why do you want to join the team?",
          "- What is your time zone, and how active are you?",
        ].join("\n"),
      },
    ],
  },
  {
    id: "support",
    label: "General Support",
    description: "Get help with anything else.",
    emoji: "📌",
    question: "What do you need help with?",
    embeds: [],
  },
  {
    id: "giveaway",
    label: "Giveaway",
    description: "Claim your giveaway prize.",
    emoji: "🎉",
    embeds: [
      {
        title: "Claim your prize",
        description: [
          "- Which giveaway did you win?",
          "- A screenshot or link to the winner announcement",
        ].join("\n"),
      },
    ],
  },
];
