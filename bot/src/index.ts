import { Bot, GrammyError, HttpError, InlineKeyboard, type Context } from "grammy";

const token = process.env.BOT_TOKEN;
const webAppUrl = process.env.WEBAPP_URL;

if (!token) {
  console.error("BOT_TOKEN is not set. Copy .env.example to .env and fill it in.");
  process.exit(1);
}
if (!webAppUrl || !webAppUrl.startsWith("https://")) {
  console.error("WEBAPP_URL must be an https:// URL (Telegram requires HTTPS).");
  process.exit(1);
}

const WEBAPP_URL: string = webAppUrl;
const bot = new Bot(token);

type Target = { quiz?: number; live?: string };

/** Mini App URL, optionally opening straight into a quiz (?quiz=<id>) or a live game (?live=<code>). */
function appUrl(target: Target = {}): string {
  const url = new URL(WEBAPP_URL);
  if (target.quiz) url.searchParams.set("quiz", String(target.quiz));
  if (target.live) url.searchParams.set("live", target.live);
  return url.toString();
}

function startPayload(target: Target): string {
  if (target.quiz) return `quiz_${target.quiz}`;
  if (target.live) return `live_${target.live}`;
  return "";
}

/**
 * Button that opens the Mini App. `web_app` buttons only work in private
 * chats, so in groups we link to the bot's private chat instead.
 */
function playKeyboard(ctx: Context, label: string, target: Target = {}): InlineKeyboard {
  if (ctx.chat?.type === "private") {
    return new InlineKeyboard().webApp(label, appUrl(target));
  }
  const payload = startPayload(target);
  const start = payload ? `?start=${payload}` : "";
  return new InlineKeyboard().url(label, `https://t.me/${ctx.me.username}${start}`);
}

// /start, or /start quiz_<id> | live_<code> from a shared link (t.me/<bot>?start=quiz_5).
bot.command("start", async (ctx) => {
  const quiz = Number(/^quiz_(\d+)$/.exec(ctx.match)?.[1]) || undefined;
  const live = /^live_([A-Za-z0-9]{4,8})$/.exec(ctx.match)?.[1]?.toUpperCase();
  if (live) {
    await ctx.reply(`You're invited to a live quiz! 🇰🇿\nGame code: ${live}\n\nTap below to join:`, {
      reply_markup: playKeyboard(ctx, "⚡ Join live game", { live }),
    });
    return;
  }
  if (quiz) {
    await ctx.reply("Someone challenged you to a quiz! 🇰🇿\n\nTap below to play:", {
      reply_markup: playKeyboard(ctx, "▶️ Play the quiz", { quiz }),
    });
    return;
  }
  await ctx.reply(
    "Сәлем! 🇰🇿 Test your knowledge of Kazakhstan — history, culture, geography.\n\n" +
      "• Earn XP for every correct answer\n" +
      "• Climb the leaderboard\n" +
      "• Create your own quizzes and share them\n" +
      "• Join a live classroom game with a code\n\n" +
      "Tap below to start:",
    { reply_markup: playKeyboard(ctx, "🎮 Play Quiz") },
  );
});

bot.command("play", async (ctx) => {
  await ctx.reply("Here you go:", { reply_markup: playKeyboard(ctx, "🎮 Play Quiz") });
});

bot.command("help", async (ctx) => {
  await ctx.reply(
    "/play — open the quiz\n" +
      "/start — welcome message\n\n" +
      "You can also use the Play button next to the message box.",
  );
});

// Anything else in a private chat: point the user at the app.
bot.on("message", async (ctx) => {
  if (ctx.chat.type !== "private") return;
  await ctx.reply("Tap below to open the quiz 👇", {
    reply_markup: playKeyboard(ctx, "🎮 Play Quiz"),
  });
});

// Without a handler, one failing update stops the whole bot.
bot.catch((err) => {
  const e = err.error;
  const where = `update ${err.ctx.update.update_id}`;
  if (e instanceof GrammyError) console.error(`Telegram error in ${where}:`, e.description);
  else if (e instanceof HttpError) console.error(`Network error in ${where}:`, e);
  else console.error(`Error in ${where}:`, e);
});

// Set the persistent menu button to launch the Mini App, and register commands.
async function configure() {
  await bot.api.setChatMenuButton({
    menu_button: {
      type: "web_app",
      text: "Play",
      web_app: { url: WEBAPP_URL },
    },
  });
  await bot.api.setMyCommands([
    { command: "play", description: "Open the quiz" },
    { command: "start", description: "Welcome message" },
    { command: "help", description: "How to use the bot" },
  ]);
}

// Stop long polling cleanly so the next run doesn't hit
// "409 Conflict: terminated by other getUpdates request".
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => bot.stop());
}

configure()
  .then(() =>
    bot.start({
      onStart: (me) => console.log(`@${me.username} is running (long polling). Mini App: ${WEBAPP_URL}`),
    }),
  )
  .catch((err) => {
    console.error("Failed to start bot:", err);
    process.exit(1);
  });
