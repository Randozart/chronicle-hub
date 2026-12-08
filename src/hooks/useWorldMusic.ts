'use client';

import { useEffect, useRef, useState } from 'react';
import { InstrumentDefinition, LigatureTrack } from '@/engine/audio/models';
import { preprocessStrudelSource, resolveAudioRefList, type ScoreScribeContext } from '@/engine/audio/strudelPreprocessor';
import { LocationDefinition, MapRegion, PlayerQualities, WorldSettings } from '@/engine/models';
import { useAudio } from '@/providers/AudioProvider';

const emptyQualities: PlayerQualities = {};
const playlistInterval = 180_000;

export interface WorldMusicOptions {
    storyId: string;
    settings: WorldSettings;
    location?: LocationDefinition | null;
    regions?: Record<string, MapRegion>;
    tracks?: Record<string, LigatureTrack>;
    instruments?: Record<string, InstrumentDefinition>;
    qualities?: PlayerQualities;
    inMenu: boolean;
    scribe?: ScoreScribeContext;
}

/** Resolves the active playlist and keeps its place across equivalent player updates. */
export function useWorldMusic({
    storyId, settings, location, regions, tracks, instruments, qualities = emptyQualities, inMenu, scribe,
}: WorldMusicOptions) {
    const { claimWorldMusic, playWorldMusic, stopMusic, updateStrudelQualities, musicMuted } = useAudio();
    const [rotation, setRotation] = useState<{ playlist: string; index: number }>();
    const locationRef = location?.musicTrackId;
    const regionRef = location?.regionId ? regions?.[location.regionId]?.musicTrackId : undefined;
    const playlist = [inMenu ? settings.menuMusicTrackId : undefined, locationRef, regionRef, settings.defaultMusicTrackId]
        .map(ref => resolveAudioRefList(ref, qualities, scribe).filter(id => tracks?.[id]?.source))
        .find(ids => ids.length > 0) ?? [];
    const playlistKey = playlist.join(',');
    const trackId = playlist[rotation?.playlist === playlistKey ? rotation.index : 0];
    const track = trackId ? tracks?.[trackId] : undefined;
    const source = track?.source;
    const renderedUrl = track?.renderedUrl;
    const latest = useRef({ playWorldMusic, stopMusic, updateStrudelQualities, instruments, qualities, settings, scribe });
    useEffect(() => {
        latest.current = { playWorldMusic, stopMusic, updateStrudelQualities, instruments, qualities, settings, scribe };
    });

    useEffect(() => claimWorldMusic(), [claimWorldMusic]);

    useEffect(() => {
        setRotation({ playlist: playlistKey, index: 0 });
        if (musicMuted || !playlistKey.includes(',')) return;
        const ids = playlistKey.split(',');
        const timer = setInterval(() => {
            setRotation(previous => ({
                playlist: playlistKey,
                index: ((previous?.playlist === playlistKey ? previous.index : 0) + 1) % ids.length,
            }));
        }, playlistInterval);
        return () => clearInterval(timer);
    }, [playlistKey, musicMuted]);

    const play = () => {
        if (!trackId || !source) return;
        const current = latest.current;
        current.playWorldMusic(storyId, { id: trackId, source, renderedUrl },
            current.qualities, Object.values(current.instruments ?? {}), current.settings.musicFadeDuration ?? 0, current.scribe);
    };

    useEffect(() => {
        if (musicMuted) return;
        if (!source) latest.current.stopMusic();
        else play();
    // Track identity and bytes, rather than location IDs or refreshed server prop identities.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [storyId, trackId, source, renderedUrl, musicMuted]);

    const resolvedCode = source?.includes('{{') ? preprocessStrudelSource(source, qualities, scribe) : undefined;
    useEffect(() => {
        if (resolvedCode === undefined || musicMuted) return;
        const timer = setTimeout(() => latest.current.updateStrudelQualities(latest.current.qualities, latest.current.scribe), 3000);
        return () => clearTimeout(timer);
    }, [resolvedCode, musicMuted]);

    return { track, play, stop: stopMusic };
}
