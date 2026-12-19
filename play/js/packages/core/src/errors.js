export class CoreError extends Error {
    code;
    constructor(code) {
        super(code);
        this.name = "CoreError";
        this.code = code;
    }
}
