'use client';

import MenuMusicControl from './MenuMusicControl';
import { useWorldMusic, type WorldMusicOptions } from '@/hooks/useWorldMusic';

/** Shares the character lobby playlist while the creation form is open. */
export default function CreationMusic(props: Omit<WorldMusicOptions, 'inMenu'>) {
    const { track } = useWorldMusic({ ...props, inMenu: true });
    return track ? <MenuMusicControl /> : null;
}
