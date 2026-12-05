declare module '@strudel/web' {
    export function initStrudel(options?: {
        prebake?: () => Promise<void>;
        audioContext?: AudioContext;
        [key: string]: unknown;
    }): Promise<unknown>;

    export function evaluate(code: string, autoplay?: boolean): Promise<void>;
    export function hush(): void;
    export function renderPatternAudio(
        pattern: unknown, cps: number, begin: number, end: number, sampleRate: number,
        maxPolyphony: number, multiChannelOrbits: boolean, downloadName: string,
    ): Promise<void>;

    /** Load sample banks from a URL or inline object. */
    export function samples(src: string | Record<string, string | string[]>): Promise<void>;

    /** Returns the shared Web Audio AudioContext used by Strudel. */
    export function getAudioContext(): AudioContext;
}
