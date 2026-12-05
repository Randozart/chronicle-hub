'use client';

import { useEffect } from 'react';
import { maxRenderCycles, maxRenderSeconds, minRenderCycles, type StrudelRenderRequest } from '@/engine/audio/strudelRender';

/** Evaluates and renders a single score in this frame's private Strudel runtime. */
async function renderScore({ code, cycles, name }: StrudelRenderRequest) {
    if (!Number.isInteger(cycles) || cycles < minRenderCycles || cycles > maxRenderCycles) {
        throw new Error('Choose a valid cycle count.');
    }

    const strudel = await import('@strudel/web');
    const repl = await strudel.initStrudel({
        prebake: () => strudel.samples(new URL('/strudel-samples', window.location.origin).href),
    }) as {
        evaluate: (code: string, autoplay: boolean) => Promise<unknown>;
        scheduler: { cps: number };
    };
    const pattern = await repl.evaluate(code, false);
    if (!pattern) throw new Error('The score could not be evaluated. Check it in live preview.');
    const { cps } = repl.scheduler;
    if (!Number.isFinite(cps) || cps <= 0 || cycles / cps > maxRenderSeconds) {
        throw new Error(`The score must render in ${maxRenderSeconds} seconds or less. Reduce the cycle count or check its tempo.`);
    }

    const filename = name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'strudel';
    await strudel.renderPatternAudio(pattern, cps, 0, cycles, 44100, 64, false, filename);
}

export default function StrudelRenderPage() {
    useEffect(() => {
        const origin = window.location.origin;
        if (window.parent === window) return;

        const receive = async (event: MessageEvent<StrudelRenderRequest>) => {
            if (event.origin !== origin || event.source !== window.parent || event.data?.type !== 'strudel-render') return;
            window.removeEventListener('message', receive);
            try {
                await renderScore(event.data);
                window.parent.postMessage({ type: 'strudel-render-complete' }, origin);
            } catch (error) {
                window.parent.postMessage({
                    type: 'strudel-render-complete',
                    error: error instanceof Error ? error.message : 'Rendering failed.',
                }, origin);
            }
        };

        window.addEventListener('message', receive);
        window.parent.postMessage({ type: 'strudel-render-ready' }, origin);
        return () => window.removeEventListener('message', receive);
    }, []);

    return null;
}
