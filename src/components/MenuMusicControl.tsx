'use client';

import { useAudio } from '@/providers/AudioProvider';

/** Exposes playback consent and mute on the character selection and creation screens. */
export default function MenuMusicControl({ showMute = true }: { showMute?: boolean }) {
    const { enableMusic, musicNeedsActivation, musicMuted, setMusicMuted } = useAudio();
    const needsActivation = !musicMuted && musicNeedsActivation;
    if (!needsActivation && !showMute) return null;

    return (
        <button type="button" className="option-button"
            onClick={needsActivation ? enableMusic : () => setMusicMuted(!musicMuted)}
            style={{ position: 'fixed', insetInlineEnd: '1rem', bottom: '1rem', zIndex: 9001 }}>
            {needsActivation ? 'Enable music' : musicMuted ? 'Unmute music' : 'Mute music'}
        </button>
    );
}
