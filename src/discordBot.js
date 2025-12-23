import { Client, GatewayIntentBits, ChannelType, WebhookClient } from "discord.js";

export class DiscordBot {
    constructor(eventBus, token, categoryID) {
        this.eventBus = eventBus;
        this.token = token;
        this.categoryID = categoryID;

        this.webhooks = new Map();
        this.client = new Client({
            intents: [
                GatewayIntentBits.Guilds,
                GatewayIntentBits.GuildMessages,
                GatewayIntentBits.MessageContent,
                GatewayIntentBits.GuildMembers
            ]
        });

        this.client.once("ready", () => console.log("(Discord)", "Discord bot logged in as", this.client.user.tag));
        this.client.on("messageCreate", (message) => this.onMessageCreate(message));
        
        this.eventBus.addEventListener("meshcoreMessage", (event) => this.onMeshcoreMessage(event));
    }

    async connect() {
        await this.client.login(this.token);
    }

    async onMessageCreate(message) {
        if (message.author.bot) return;
        if (message.webhookId) return;
        if (!message.guild) return;

        const channel = message.channel;

        if (channel.type !== ChannelType.GuildText) return;
        if (!channel.parent || channel.parent.id !== this.categoryID) return;

        console.log("(Discord)", `[#${channel.name}] ${message.author.tag}: ${message.content}`);

        this.eventBus.dispatchEvent(new CustomEvent("discordMessage", {
            detail: {
                channelName: channel.name,
                userName: message.author.tag,
                message: message.content
            }
        }));
    }

    async onMeshcoreMessage(event) {
        let { channelName, userName, message } = event.detail;

        const guild = this.client.guilds.cache.first();
        if (!guild) return;

        message = await this.replaceMentions(message, guild);

        const channel = guild.channels.cache.find(ch =>
            ch.type === ChannelType.GuildText &&
            ch.name === channelName &&
            ch.parent?.id === this.categoryID
        );

        if (!channel) {
            const category = guild.channels.cache.get(this.categoryID);
            if (!category) return;

            await guild.channels.create({
                name: channelName,
                type: ChannelType.GuildText,
                parent: category.id
            });
        }

        let webhook = this.webhooks.get(channel.id);

        if (!webhook) {
            const hooks = await channel.fetchWebhooks();
            webhook = hooks.find(w => w.owner?.id === this.client.user.id);

            if (!webhook) {
                webhook = await channel.createWebhook({
                    name: "Meshcore Relay"
                });
            }

            this.webhooks.set(channel.id, webhook);
        }

        const webhookClient = new WebhookClient({
            id: webhook.id,
            token: webhook.token
        });

        await webhookClient.send({
            content: message,
            username: userName
        });
    }

    async replaceMentions(message, guild) {
        const regex = /@\[(.+?) via discord\]/g;
        const matches = [...message.matchAll(regex)];

        for (const match of matches) {
            const name = match[1];

            let member = guild.members.cache.find(
                m => m.user.username === name
            );

            if (!member) {
                const results = await guild.members.search({
                    query: name,
                    limit: 1
                });
                member = results.first();
            }

            if (member) {
                message = message.replace(
                    match[0],
                    `<@${member.id}>`
                );
            }
        }

        return message;
    }
}
