export class Echo {
    constructor(meshcore) {
        this.meshcore = meshcore;

        this.meshcore.registerCommand("echo", (args, message) => this.handelEchoCommand(args, message));
    }

    async handelEchoCommand(args, message) {
        await this.meshcore.sendResponce(message, args[0]);
    }
}
