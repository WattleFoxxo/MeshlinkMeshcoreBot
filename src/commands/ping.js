export class Ping {
    constructor(meshcore) {
        this.meshcore = meshcore;

        this.meshcore.registerCommand("ping", (args, message) => this.handelPingCommand(args, message));
    }

    async handelPingCommand(args, message) {
        await this.meshcore.sendResponce(message, "pong");
    }
}
