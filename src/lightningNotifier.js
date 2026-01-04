import { WebSocket } from "ws";

export class LightningNotifier {
    constructor(meshcore, discord, warningChannel) {
        this.meshcore = meshcore;
        this.discord = discord;
        this.warningChannel = warningChannel;

        this.socket = null;
    }
    
    connect() {
        const servers = [1, 7, 8];
        const id = servers[Math.floor(Math.random() * servers.length)];

        this.socket = new WebSocket(`wss://ws${id}.blitzortung.org:443/`);

        this.socket.on("open", () => this.onConnected());
        this.socket.on("close", () => this.onDisconnect());

        this.socket.on("message", (data) => this.onStrike(data));
        this.socket.on("error", (error) => console.error("(LightningNotifier)", "WebSocket error:", error));
    }

    onStrike(data) {
        const strike = JSON.parse(this.decodeLZW(data.toString()));
        if (!strike) return;

        const distances = this.meshcore.contacts.map(contact => {
            const lat = this.toSigned32(contact.advLat) / 1e6;
            const lon = this.toSigned32(contact.advLon) / 1e6;

            if (lat === 0 && lon === 0) return null;

            const distance = this.getDistance(lat, lon, strike.lat, strike.lon);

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
        }).filter(contact => contact !== null);

        distances.forEach((contact) => {
            if (contact.distanceKm < 1) {
                console.log("(LightningNotifier)", `Strike detected within 1km of ${contact.name} Strike:`, contact.strike);
                this.sendWarning("1km", contact);
            } else if (contact.distanceKm < 5) {
                console.log("(LightningNotifier)", `Strike detected within 5km of ${contact.name} Strike:`, contact.strike);
                // this.sendWarning("5km", contact); // Too spammy
            } else if (contact.distanceKm < 20) {
                console.log("(LightningNotifier)", `Strike detected within 20km of ${contact.name} Strike:`, contact.strike);
                // this.sendWarning("20km", contact); // Too spammy
            }
        });
    }

    async sendWarning(warning, contact) {
        const channel = await this.discord.client.channels.fetch(this.warningChannel);
        if (!channel || !channel.isTextBased()) return console.error("(LightningNotifier)", "Channel not found or not a text channel");

        const embed = {
            title: `Lightning warning for **${contact.name}**`,
            description: `Lightning strike detected within ${warning} of **${contact.name}**`,
            color: 15859500,
            fields: [
                { name: "Distance", value: `${contact.strike.distance}km`, inline: false },
                { name: "Strike Location", value: `${contact.strike.lat}, ${contact.strike.lon}`, inline: false },
                { name: "Time", value: `${contact.strike.time}`, inline: false }
            ]
        };

        await channel.send({ embeds: [embed] });
    }

    onConnected() {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({
                a: 111
            }));
        }

        console.log("(LightningNotifier)", "Connected to lightning server:", this.socket.url);
    }

    async onDisconnect() {
        console.log("(LightningNotifier)", "Disconnected from lightning server, Reconnecting after 5000ms...");

        await new Promise(resolve => setTimeout(resolve, 5000)); // Timeout to avoid spamming
        this.connect();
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

            dictionary[code] = prev + entry[0];
            code++;

            prev = entry;
        }

        return result;
    }

    toSigned32(number) {
        return number > 0x7FFFFFFF ? number - 0x100000000 : number;
    }

    getDistance(lat1, lon1, lat2, lon2) {
        const R = 6371; // Radius of the Earth in km
        const toRad = angle => angle * (Math.PI / 180);

        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);

        const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);

        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distance = R * c;

        return distance;
    }
}
