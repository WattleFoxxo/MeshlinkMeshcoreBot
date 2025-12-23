import "dotenv/config";
import { MeshcoreBot } from "./meshcoreBot.js";
import { DiscordBot } from "./discordBot.js";

const MESHCORE_SERIAL = process.env.MESHCORE_SERIAL || "/dev/ttyACM0";
const MESHCORE_CHANNEL_WHITELIST = process.env.MESHCORE_CHANNEL_WHITELIST || "";

const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const DISCORD_CATEGORY = process.env.DISCORD_CATEGORY;

const eventBus = new EventTarget();

const meshcore = new MeshcoreBot(eventBus, MESHCORE_SERIAL, MESHCORE_CHANNEL_WHITELIST);
const discord = new DiscordBot(eventBus, DISCORD_TOKEN, DISCORD_CATEGORY);

meshcore.connect();
discord.connect();
