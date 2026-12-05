export const minRenderCycles = 1;
export const maxRenderCycles = 128;
export const maxRenderSeconds = 180;

export interface StrudelRenderRequest {
    type: 'strudel-render';
    code: string;
    cycles: number;
    name: string;
}

/** Runs the native offline renderer in its own document so it can close its audio context. */
export function downloadStrudelRender(request: StrudelRenderRequest): Promise<void> {
    return new Promise((resolve, reject) => {
        const frame = document.createElement('iframe');
        frame.hidden = true;
        frame.title = 'Strudel audio renderer';

        const finish = (error?: Error) => {
            clearTimeout(timeout);
            window.removeEventListener('message', receive);
            frame.remove();
            if (error) reject(error);
            else resolve();
        };
        const receive = (event: MessageEvent) => {
            if (event.origin !== window.location.origin || event.source !== frame.contentWindow) return;
            if (event.data?.type === 'strudel-render-ready') {
                frame.contentWindow?.postMessage(request, window.location.origin);
            } else if (event.data?.type === 'strudel-render-complete') {
                finish(event.data.error ? new Error(event.data.error) : undefined);
            }
        };
        const timeout = setTimeout(() => finish(new Error('Rendering timed out. Try fewer cycles.')), 120_000);
        window.addEventListener('message', receive);
        frame.src = '/tools/strudel-render';
        document.body.append(frame);
    });
}
