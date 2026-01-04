import "dotenv/config";
import { MeshcoreBot } from "./meshcoreBot.js";
import { DiscordBot } from "./discordBot.js";
import { LightningNotifier } from "./lightningNotifier.js";

// Commands
import { Echo } from "./commands/echo.js";
import { Ping } from "./commands/ping.js";

const MESHCORE_SERIAL = process.env.MESHCORE_SERIAL || "/dev/ttyACM0";
const MESHCORE_CHANNEL_WHITELIST = process.env.MESHCORE_CHANNEL_WHITELIST || "";
const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const DISCORD_CATEGORY = process.env.DISCORD_CATEGORY;
const LIGHTNING_CHANNEL = process.env.LIGHTNING_CHANNEL;

// Modules
const meshcore = new MeshcoreBot(MESHCORE_SERIAL, MESHCORE_CHANNEL_WHITELIST);
const discord = new DiscordBot(DISCORD_TOKEN, DISCORD_CATEGORY);
const lightning = new LightningNotifier(meshcore, discord, LIGHTNING_CHANNEL);

// Commands
const echo_command = new Echo(meshcore);
const ping_command = new Ping(meshcore);

// Link Meshcore and Discord
meshcore.addEventListener("message", (event) => discord.onMeshcoreMessage(event));
discord.addEventListener("message", (event) => meshcore.onDiscordMessage(event));

// Connect to everything
await meshcore.connect();
await discord.connect();
lightning.connect();
