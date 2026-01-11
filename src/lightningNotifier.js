import { WebSocket } from "ws";

export class LightningNotifier {
    constructor(meshcore, discord, warningChannel) {
        this.meshcore = meshcore;
        this.discord = discord;
        this.warningChannel = warningChannel;

        this.socket = null;

        this.reconnectDelay = 1000;
        this.maxReconnectDelay = 30000;
        this.reconnectTimer = null;

        this.lastMessageAt = 0;
        this.heartbeatTimer = null;

        this.isShuttingDown = false;
    }

    connect() {
        if (this.isShuttingDown) return;

        this.cleanupSocket();

        const servers = [1, 7, 8];
        const id = servers[Math.floor(Math.random() * servers.length)];
        const url = `wss://ws${id}.blitzortung.org:443/`;

        this.socket = new WebSocket(url);

        this.socket.on("open", () => this.onConnected());
        this.socket.on("message", data => this.onMessage(data));
        this.socket.on("close", () => this.onDisconnect());
        this.socket.on("error", err =>
            console.error("(LightningNotifier)", "WebSocket error:", err)
        );
    }

    onConnected() {
        if (!this.socket) return;

        this.reconnectDelay = 1000;
        this.lastMessageAt = Date.now();

        this.socket.send(JSON.stringify({ a: 111 }));
        this.startHeartbeat();

        console.log("(LightningNotifier)", "Connected to lightning server:", this.socket.url);
    }

    onDisconnect() {
        if (this.isShuttingDown) return;

        clearInterval(this.heartbeatTimer);

        const jitter = Math.random() * 500;
        const delay = Math.min(
            this.reconnectDelay + jitter,
            this.maxReconnectDelay
        );

        console.log("(LightningNotifier)", `Disconnected. Reconnecting in ${Math.round(delay)}ms...`);

        clearTimeout(this.reconnectTimer);

        this.reconnectTimer = setTimeout(() => {
            this.connect();
            this.reconnectDelay = Math.min(
                this.reconnectDelay * 2,
                this.maxReconnectDelay
            );
        }, delay);
    }

    forceReconnect() {
        if (this.socket) {
            this.socket.terminate();
        }
    }

    cleanupSocket() {
        clearTimeout(this.reconnectTimer);
        clearInterval(this.heartbeatTimer);

        if (this.socket) {
            this.socket.removeAllListeners();
            this.socket.terminate();
            this.socket = null;
        }
    }

    shutdown() {
        this.isShuttingDown = true;
        this.cleanupSocket();
    }

    startHeartbeat() {
        clearInterval(this.heartbeatTimer);

        this.heartbeatTimer = setInterval(() => {
            const silenceMs = Date.now() - this.lastMessageAt;

            // If no data for 30s, assume the connection is dead
            if (silenceMs > 30000) {
                console.warn(
                    "(LightningNotifier)",
                    "No data for 30s, forcing reconnect"
                );
                this.forceReconnect();
            }
        }, 10000);
    }

    onMessage(data) {
        this.lastMessageAt = Date.now();
        this.onStrike(data);
    }

    onStrike(data) {
        let strike;
        try {
            strike = JSON.parse(this.decodeLZW(data.toString()));
        } catch {
            return;
        }

        if (!strike?.lat || !strike?.lon) return;

        const contacts = this.meshcore.contacts.map(contact => {
            const lat = this.toSigned32(contact.advLat) / 1e6;
            const lon = this.toSigned32(contact.advLon) / 1e6;

            if (lat === 0 && lon === 0) return null;

            const distance = this.getDistance(
                lat,
                lon,
                strike.lat,
                strike.lon
            );

            return {
                name: contact.advName,
                lat,
                lon,
                strike: {
                    lat: strike.lat,
                    lon: strike.lon,
                    time: new Date(Math.floor(strike.time / 1e6)),
                    distance
                }
            };
        }).filter(Boolean);

        for (const contact of contacts) {
            const d = contact.strike.distance;

            if (d < 1) this.sendWarning("1km", contact);
        }
    }

    async sendWarning(warning, contact) {
        console.log("(LightningNotifier)", `Strike within ${warning} of ${contact.name}`, contact.strike);

        const channel = await this.discord.client.channels.fetch(this.warningChannel);

        if (!channel || !channel.isTextBased()) {
            console.error("(LightningNotifier)", "Channel not found or not text-based");
            return;
        }

        const embed = {
            title: `Lightning warning for ${contact.name}`,
            description: `Lightning strike detected within ${warning}`,
            color: 15859500,
            fields: [
                {
                    name: "Distance",
                    value: `${contact.strike.distance.toFixed(2)} km`
                },
                {
                    name: "Strike Location",
                    value: `${contact.strike.lat}, ${contact.strike.lon}`
                },
                {
                    name: "Time",
                    value: contact.strike.time.toISOString()
                }
            ]
        };

        await channel.send({ embeds: [embed] });
    }

    decodeLZW(data) {
        const dictionary = {};
        const chars = data.split("");
        let result = chars[0];
        let prev = chars[0];
        let code = 256;

        for (let i = 1; i < chars.length; i++) {
            const char = chars[i];
            const charCode = char.charCodeAt(0);

            let entry;
            if (charCode < 256) {
                entry = char;
            } else if (dictionary[charCode]) {
                entry = dictionary[charCode];
            } else {
                entry = prev + prev[0];
            }

            result += entry;
            dictionary[code++] = prev + entry[0];
            prev = entry;
        }

        return result;
    }

    toSigned32(number) {
        return number > 0x7fffffff
            ? number - 0x100000000
            : number;
    }

    getDistance(lat1, lon1, lat2, lon2) {
        const R = 6371;
        const toRad = v => v * (Math.PI / 180);

        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);

        const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat1)) *
                Math.cos(toRad(lat2)) *
                Math.sin(dLon / 2) ** 2;

        return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
    }
}
