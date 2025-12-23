import "dotenv/config";
import { Constants, NodeJSSerialConnection } from "@liamcottle/meshcore.js";

// Commands
import { Echo } from "./commands/echo.js";
import { Ping } from "./commands/ping.js";

export class MeshcoreBot {
    constructor(eventBus, serialPort, channelWhitelist) {        
        this.eventBus = eventBus;
        this.serialPort = serialPort;
        this.channelWhitelist = channelWhitelist;

        this.channelsByIndex = new Map();
        this.channelsByName = new Map();
        this.commands = new Map();
        this.connection = new NodeJSSerialConnection(this.serialPort);
        
        this.connection.on("connected", () => this.onConnected());
        this.connection.on(Constants.PushCodes.MsgWaiting, () => this.onMessage());
        this.eventBus.addEventListener("discordMessage", (event) => this.onDiscordMessage(event));

        new Echo(this);
        new Ping(this);
    }
    
    async connect() {
        console.log("(Meshcore)", "Connecting to device..");
        await this.connection.connect();
    }
    
    async onConnected() {
        console.log("(Meshcore)", "Connected to device");

        await this.connection.syncDeviceTime();
        await this.connection.sendFloodAdvert();

        this.selfInfo = await this.connection.getSelfInfo();

        console.log("(Meshcore)", "Device info:", this.selfInfo);

        const channels = await this.connection.getChannels();
        channels.forEach((channel, index) => {
            if (channel.name) {
                const name = ((channel.name[0] == "#") ? channel.name.slice(1) : channel.name).toLowerCase();

                this.channelsByIndex.set(index, name);
                this.channelsByName.set(name, index); 
            }
        });

        console.log("(Meshcore)", "Listerning on channels:");

        this.channelsByIndex.forEach((_, channel) => {
            const name = this.channelsByIndex.get(channel);
            console.log("(Meshcore) -", name, this.channelWhitelist.includes(name) ? "(bot channel)" : ""); 
        });
    }

    async onMessage() {
        try {
            const waitingMessages = await this.connection.getWaitingMessages();
            for(const message of waitingMessages) {
                if(message.contactMessage){
                    await this.onContactMessage(message.contactMessage);
                } else if(message.channelMessage) {
                    await this.onChannelMessage(message.channelMessage);
                }
            }
        } catch (error) {
            console.log(error);
        }
    }

    async onContactMessage(message) {
        const contact = await this.connection.findContactByPublicKeyPrefix(message.pubKeyPrefix);

        if (!contact) {
            console.log("(Meshcore)", "Did not find contact for received message");
            return;
        }

        this.onCommand(message);
    }

    async onChannelMessage(message) {
        console.log("(Meshcore)", "Received channel message:", message);
        
        const name = message.text.split(":")[0];
        const content = message.text.split(":").slice(1).join(":").slice(1);
        const channel = this.channelsByIndex.get(message.channelIdx, name);

        console.log("(Meshcore)", `[#${channel}] ${name}: ${content}`);
        
        this.eventBus.dispatchEvent(new CustomEvent("meshcoreMessage", {
            detail: {
                channelName: channel,
                userName: name,
                message: content
            }
        }));

        if (this.channelWhitelist.includes(this.channelsByIndex.get(message.channelIdx, name))) this.onCommand(message);
    }

    async onCommand(message) {
        const content = message.text.split(":").slice(1).join(":");

        // Parse command
        const regex = /@\[[^\]]+\]|"([^"]*)"|'([^']*)'|\S+/g;
        const matches = [];
        let match;

        while ((match = regex.exec(content)) !== null) {
            if (match[1]) {
                matches.push(match[1]);
            } else if (match[2]) {
                matches.push(match[2]);
            } else {
                matches.push(match[0]);
            }
        }

        if (matches[0] != `@[${this.selfInfo.name}]`) return; // not for us

        const command = matches[1];
        const args = matches.slice(2);

        console.log("(Meshcore)", "Running command", command, "with args", args);

        try {
            this.commands.get(command)(args, message);
        } catch (error) {
            console.log("(Meshcore)", error);
        }
    }

    async onDiscordMessage(event) {
        const { channelName, userName, message } = event.detail;

        if (!channelName || !userName || !message) return;

        const channel = this.channelsByName.get(channelName);

        try {
            await this.connection.setAdvertName(`${userName} via discord`); // Hacky but works :)
            await this.connection.sendChannelTextMessage(channel, message);
            await this.connection.setAdvertName(this.selfInfo.name);
        } catch (error) {
            console.log("(Meshcore)", error);
        }
    }

    registerCommand(name, callback) {
        this.commands.set(name, callback);
    }

    async sendResponce(referenceMessage, responce) {
        if (referenceMessage.pubKeyPrefix) {
            const contact = await this.connection.findContactByPublicKeyPrefix(referenceMessage.pubKeyPrefix);

            if (!contact) {
                console.log("(Meshcore)", "Did not find contact for received message");
                return;
            }

            await this.connection.sendTextMessage(contact.publicKey, responce, Constants.TxtTypes.Plain);
        } else {
            await this.connection.sendChannelTextMessage(referenceMessage.channelIdx, responce);

            const channel = this.channelsByIndex.get(referenceMessage.channelIdx);

            this.eventBus.dispatchEvent(new CustomEvent("meshcoreMessage", {
                detail: {
                    channelName: channel,
                    userName: this.selfInfo.name,
                    message: responce
                }
            }));
        }

    }
}
