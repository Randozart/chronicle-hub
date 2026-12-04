'use client';

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { CharacterDocument, CharacterEnding, LocationDefinition, Opportunity, PlayerQualities, QualityDefinition, Storylet, WorldSettings, ImageDefinition, CategoryDefinition, MapRegion, DeckDefinition, MarketDefinition, SystemMessage, WorldConfig } from '@/engine/models';
import NexusLayout from './layouts/NexusLayout';
import LondonLayout from './layouts/LondonLayout';
import ElysiumLayout from './layouts/ElysiumLayout';
import TabletopLayout from './layouts/TabletopLayout';
import CinematicLayout from './layouts/CinematicLayout';
import MapModal from './MapModal';
import { isExpiredHeldEvent, isExpiredOpportunity } from '@/engine/opportunityEligibility';
import { GameEngine } from '@/engine/gameEngine';
import CharacterLobby from './CharacterLobby';
import CharacterSheet from './CharacterSheet';
import LocationHeader from './LocationHeader';
import LocationStorylets from './LocationStorylets';
import OpportunityHand from './OpportunityHand';
import EndingScreen from './EndingScreen';
import StoryletDisplay, { ResolutionState } from './StoryletDisplay'; 
import ProfilePanel from './ProfilePanel';
import Possessions from './Possessions';
import ActionTimer from './ActionTimer';
import WalletHeader from './WalletHeader';
import MarketInterface from './MarketInterface';
import GameImage from '@/components/GameImage';
import { InstrumentDefinition, LigatureTrack } from '@/engine/audio/models';
import { resolveAudioRef, resolveAudioRefList } from '@/engine/audio/strudelPreprocessor';
import { useAudio } from '@/providers/AudioProvider';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import CharacterInspector from '@/app/create/[storyId]/players/components/CharacterInspector';
import { ToastProvider } from '@/providers/ToastProvider';
import GameModal from './GameModal';
import LivingStories from './LivingStories';
import { useTheme } from '@/providers/ThemeProvider';
import { DeckState, getDeckStates } from '@/engine/deckLogic';
import AudioSettingsModal from './AudioSettingsModal';
import { VolumeIcon, MuteIcon } from './icons/Icons';
import { evaluateMarketId } from '@/utils/propertyHelpers';
import { findEligibleAutofire } from '@/utils/autofire';

interface GameHubProps {
    initialCharacter: CharacterDocument | null; 
    initialLocation: LocationDefinition | null;
    initialHand: Opportunity[];
    locationStorylets: Storylet[];
    availableCharacters: { 
        characterId: string; 
        name: string; 
        currentLocationId: string; 
        lastActionTimestamp?: string;
        portrait?: string | null; 
    }[];
    qualityDefs: Record<string, QualityDefinition>;
    storyletDefs: Record<string, Storylet>;
    opportunityDefs: Record<string, Opportunity>; 
    settings: WorldSettings;
    imageLibrary: Record<string, ImageDefinition>;
    categories: Record<string, CategoryDefinition>;
    locations: Record<string, LocationDefinition>;
    regions: Record<string, MapRegion>;
    storyId: string; 
    deckDefs: Record<string, DeckDefinition>;
    markets: Record<string, MarketDefinition>;
    worldState: PlayerQualities;
    systemMessage?: SystemMessage | null;
    activeEvent?: Storylet | Opportunity | null;
    instruments?: Record<string, InstrumentDefinition>;
    musicTracks?: Record<string, LigatureTrack>;
    isPlaytesting?: boolean;
    deckStates?: Record<string, DeckState>;
    isGuest?: boolean;
    isMenu?: boolean; 
}

const PlaytestLogger = ({ logs, onClear }: { logs: { message: string, type: string }[], onClear: () => void }) => {
    const logContainerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (logContainerRef.current) {
            logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
        }
    }, [logs]);

    const typeColor: Record<string, string> = {
        'EVAL': 'var(--accent-highlight)',
        'COND': 'var(--warning-color)',
        'FX': 'var(--success-color)'
    };

    return (
        <div style={{
            position: 'fixed', bottom: 20, left: 20, width: '450px', height: '300px',
            background: 'var(--bg-panel)', border: '1px solid var(--tool-border)',
            borderRadius: 'var(--border-radius)', boxShadow: 'var(--shadow-modal)',
            zIndex: 10000, display: 'flex', flexDirection: 'column'
        }}>
            <div style={{ padding: '0.5rem 1rem', background: 'var(--bg-main)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--tool-border)'}}>
                <h4 style={{ margin: 0, color: 'var(--tool-text-header)'}}>ScribeScript Live Log</h4>
                <button onClick={onClear} style={{ background: 'var(--bg-item)', border: '1px solid var(--tool-border)', color: 'var(--tool-text-dim)', fontSize: '0.7rem', padding: '2px 8px', borderRadius: '4px', cursor: 'pointer' }}>Clear</button>
            </div>
            <div ref={logContainerRef} style={{ flex: 1, overflowY: 'auto', padding: '0.5rem', fontFamily: 'monospace', fontSize: '0.8rem' }}>
                {logs.map((log, index) => (
                    <div key={index} style={{ display: 'flex', borderBottom: '1px solid var(--tool-bg-header)' }}>
                        <span style={{ color: typeColor[log.type] || 'var(--tool-text-dim)', padding: '4px 8px', flexShrink: 0 }}>[{log.type}]</span>
                        <pre style={{ margin: 0, padding: '4px', whiteSpace: 'pre-wrap', wordBreak: 'break-all', color: 'var(--tool-text-main)' }}>{log.message}</pre>
                    </div>
                ))}
            </div>
        </div>
    );
};

const ZoomControls = () => {
    const { zoom, setZoom } = useTheme();
    
    const btnStyle = {
        background: 'transparent',
        border: '1px solid var(--border-light)',
        color: 'var(--text-secondary)',
        borderRadius: '4px',
        width: '32px', height: '32px',
        cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '0.9rem',
        padding: 0
    };

    return (
        <div className="theme-zoom-controls" style={{ display: 'flex', gap: '2px', background: 'var(--bg-item)', borderRadius: '4px', padding: '2px', border: '1px solid var(--border-color)' }}>
            <button 
                onClick={() => setZoom(zoom - 10)}
                style={{ ...btnStyle, border: 'none', width: '24px', fontSize: '1rem' }}
                title="Zoom Out"
                className="hover:text-emphasis"
            >
                −
            </button>
            
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', padding: '0 4px', minWidth: '35px', justifyContent: 'center', userSelect: 'none' }}>
                {zoom}%
            </div>

            <button 
                onClick={() => setZoom(zoom + 10)}
                style={{ ...btnStyle, border: 'none', width: '24px', fontSize: '1rem' }}
                title="Zoom In"
                className="hover:text-emphasis"
            >
                +
            </button>
        </div>
    );
};

export default function GameHub(props: GameHubProps) {
    const router = useRouter();
    const [character, setCharacter] = useState<CharacterDocument | null>(props.initialCharacter);
    const inCharacterMenu = !character;
    const [isGuestMode] = useState(!!props.isGuest);
    const [location, setLocation] = useState<LocationDefinition | null>(props.initialLocation);
    const [hand, setHand] = useState<Opportunity[]>(props.initialHand);
    const [activeEvent, setActiveEvent] = useState<Storylet | Opportunity | null>(props.activeEvent || null);
    const [isLoading, setIsLoading] = useState(false);
    const [showMap, setShowMap] = useState(false);
    const [showMarket, setShowMarket] = useState(false);
    const [activeTab, setActiveTab] = useState<'story' | 'possessions' | 'profile' | 'living'>('story');
    const [eventSource, setEventSource] = useState<'story' | 'item'>('story');
    const [alertState, setAlertState] = useState<{ isOpen: boolean, title: string, message: string } | null>(null);
    const [deckStates, setDeckStates] = useState<Record<string, DeckState>>(props.deckStates || {});

    const { stop, playTrack, playStrudelTrack, stopStrudelTrack, stopMusic, enableMusic, musicNeedsActivation, isStrudelPlaying, updateStrudelQualities, playSample, musicMuted, setMusicMuted } = useAudio();
    const stopMusicOnExit = useRef(stopMusic);
    useEffect(() => {
        stopMusicOnExit.current = stopMusic;
    }, [stopMusic]);
    useEffect(() => () => stopMusicOnExit.current(), []);
    const [activeResolution, setActiveResolution] = useState<ResolutionState | null>(null);
    const [isTransitioning, setIsTransitioning] = useState(false);
    const [isMobile, setIsMobile] = useState(false);
    const [showHiddenQualities, setShowHiddenQualities] = useState(false);
    const [showInspector, setShowInspector] = useState(false);
    const [isMounted, setIsMounted] = useState(false);
    const [logs, setLogs] = useState<{ message: string, type: 'EVAL' | 'COND' | 'FX', timestamp: number }[]>([]);
    const [showLogger, setShowLogger] = useState(false);
    const [currentMusicTrackId, setCurrentMusicTrackId] = useState<string | null>(null);
    const [showAudioSettings, setShowAudioSettings] = useState(false);
    const logQueue = useRef<{ message: string, type: 'EVAL' | 'COND' | 'FX' }[]>([]);
    // Playlist cycling — the resolved list of track IDs for the current location/region/world
    const playlistRef = useRef<string[]>([]);
    const playlistIndexRef = useRef<number>(0);
    const cycleIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
    // Always-current qualities reference for use inside interval callbacks
    const qualitiesRef = useRef<PlayerQualities>(props.initialCharacter?.qualities ?? {});
    
    const handleLog = useCallback((message: string, type: 'EVAL' | 'COND' | 'FX') => {
        logQueue.current.push({ message, type });
    }, []);

    const handleAcknowledgeEvent = useCallback(async (instanceId: string) => {
        if (!character) return;
        try {
            const res = await fetch('/api/character/acknowledge-event', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ storyId: props.storyId, characterId: character.characterId, instanceId: instanceId, guestState: isGuestMode ? character : undefined })
            });
            const data = await res.json();
            if (data.success && data.character) setCharacter(data.character);
        } catch (e) { console.error("Ack error", e); }
    }, [character, props.storyId]);

    const handleSocialRespond = useCallback(async (instanceId: string, action: 'accept' | 'decline') => {
        if (!character) return;
        try {
            const res = await fetch('/api/social/respond', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ storyId: props.storyId, characterId: character.characterId, instanceId: instanceId, action: action, guestState: isGuestMode ? character : undefined })
            });
            const data = await res.json();
            if (data.success && data.character) setCharacter(data.character);
        } catch (e) { console.error("Social respond error", e); }
    }, [character, props.storyId, isGuestMode]);

    const showEvent = useCallback(async (eventId: string | null, source: 'story' | 'item' = 'story') => {
        if (!eventId) { setActiveEvent(null); setActiveResolution(null); return; }
        setEventSource(source);
        setIsLoading(true);
        try {
            if (!character) return;
            setActiveResolution(null);
            const response = await fetch(`/api/storylet/${eventId}?storyId=${props.storyId}&characterId=${character.characterId}`);
            if (!response.ok) throw new Error("Event not found");
            setActiveEvent(await response.json());
        } catch (error) { console.error(error); setActiveEvent(null); } finally { setIsLoading(false); }
    }, [props.storyId, character]);

    const handleQualitiesUpdate = useCallback((newQualities: PlayerQualities, newDefinitions?: Record<string, QualityDefinition>, newEquipment?: Record<string, string | null>, newPendingEvents?: any[], updatedHand?: Record<string, string[]>, ended?: CharacterEnding) => {
        setCharacter(prev => {
            if (!prev) return null;
            const updated: CharacterDocument = { ...prev, qualities: { ...newQualities } };
            if (newDefinitions) updated.dynamicQualities = { ...(prev.dynamicQualities || {}), ...newDefinitions };
            if (newEquipment) updated.equipment = { ...newEquipment };
            if (newPendingEvents) updated.pendingEvents = newPendingEvents;
            if (updatedHand) updated.opportunityHands = updatedHand;
            if (ended) updated.ended = ended;
            return updated;
        });
    }, []);

    const handleCharacterUpdate = useCallback((newCharacterState: CharacterDocument) => {
        setCharacter({ ...newCharacterState, qualities: { ...newCharacterState.qualities } });
    }, []);

    const handleEventFinish = useCallback((newQualities: PlayerQualities, redirectId?: string, moveToId?: string, newEquipment?: Record<string, string | null>, newPendingEvents?: any[]) => {
        setActiveResolution(null);
        if (eventSource === 'item' && !redirectId && !moveToId) setActiveTab('possessions');
        setCharacter(prev => {
            if (!prev) return null;
            const newChar: CharacterDocument = {
                ...prev,
                qualities: { ...newQualities },
                currentStoryletId: redirectId ?? '',
            };
            if (moveToId) newChar.currentLocationId = moveToId;
            if (newEquipment) newChar.equipment = { ...newEquipment };
            if (newPendingEvents) newChar.pendingEvents = newPendingEvents; 
            return newChar;
        });
        showEvent(redirectId ?? null, 'story');
    }, [showEvent, eventSource]);

    const handleCardPlayed = useCallback((cardId: string) => {
        setHand(prev => prev.filter(c => c.id !== cardId));
    }, []);

    const handleDrawForDeck = useCallback(async (deckId: string) => {
        if (isLoading || !character) return;
        setIsLoading(true);
        try {
            const requestId = globalThis.crypto?.randomUUID?.()
                ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
            const body = JSON.stringify({
                storyId: props.storyId,
                characterId: character.characterId,
                deckId,
                requestId,
                guestState: isGuestMode ? character : undefined,
            });
            let response: Response;
            try {
                response = await fetch('/api/deck/draw', { method: 'POST', body });
            } catch {
                // A lost response may still have committed. Reuse the same id so
                // the server can replay instead of charging again.
                response = await fetch('/api/deck/draw', { method: 'POST', body });
            }
            const data = await response.json();
            if (data.success) {
                const newCards = (data.hand || []) as Opportunity[];
                // Play draw sound if the deck has one configured (ScribeScript/playlist resolved)
                const deckDef = props.deckDefs?.[deckId];
                const drawSoundUrl = resolveAudioRef(deckDef?.drawSoundId, character?.qualities ?? {});
                if (drawSoundUrl) playSample(drawSoundUrl);
                setHand(prev => {
                    const currentHand = prev || [];
                    const otherDecksCards = currentHand.filter(c => c.deck !== deckId);
                    return [...otherDecksCards, ...newCards];
                });
                setCharacter(prev => prev ? {
                    ...prev,
                    opportunityHands: { ...(prev.opportunityHands || {}), [deckId]: newCards.map(c => c.id) },
                    qualities: data.newQualities || prev.qualities,
                    deckCharges: data.newCharges || prev.deckCharges,
                    currentStoryletId: data.currentStoryletId ?? '',
                    lastDrawAutoPlayedCardId: data.autoPlayedCardId ?? null,
                    drawVersion: data.drawVersion ?? prev.drawVersion,
                    lastDrawRequestId: data.lastDrawRequestId ?? prev.lastDrawRequestId
                } : null);

                if (data.autoPlayedCardId) {
                    showEvent(data.autoPlayedCardId, 'story');
                }
            } else {
                setAlertState({ isOpen: true, title: "Cannot Draw", message: data.message || "Failed to draw." });
            }
        } catch (e) { console.error(e); } finally { setIsLoading(false); }
    }, [isLoading, character, props.storyId]);

    const handleDeckRegen = useCallback(async () => {
        if (!character) return;
        try {
            const res = await fetch('/api/deck/regen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, 
                body: JSON.stringify({ storyId: props.storyId, characterId: character.characterId, guestState: isGuestMode ? character : undefined }) });
            const data = await res.json();
            if (data.success) {
                setCharacter(prev => prev ? { ...prev, deckCharges: data.deckCharges, lastDeckUpdate: data.lastDeckUpdate } : null);
            }
        } catch (e) { console.error("Failed to regen deck:", e); }
    }, [character, props.storyId]);

    const handleDiscard = useCallback(async (deckId: string, cardId: string) => {
        if (!character) return;
        try {
            const res = await fetch('/api/deck/draw', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, 
                body: JSON.stringify({ storyId: props.storyId, characterId: character.characterId, cardId, deckId, guestState: isGuestMode ? character : undefined }) });
            const data = await res.json();
            if (data.success) {
                setHand(prev => prev.filter(c => c.id !== cardId));
                setCharacter(prev => prev ? { ...prev, opportunityHands: { ...(prev.opportunityHands || {}), [deckId]: data.hand.map((c: Opportunity) => c.id) } } : null);
            }
        } catch (e) { console.error(e); }
    }, [character, props.storyId]);

    const handleTravel = useCallback(async (targetId: string) => {
        if (activeEvent) { setAlertState({ isOpen: true, title: "Cannot Travel", message: "You must finish the current event before travelling." }); return; }
        if (!character) return;
        setIsTransitioning(true); 
        try {
            const res = await fetch('/api/travel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, 
                body: JSON.stringify({ storyId: props.storyId, targetLocationId: targetId, characterId: character.characterId, guestState: isGuestMode ? character : undefined }) });
            const data = await res.json();
            if (data.success) {
                setShowMap(false);
                // Play travel sting for the destination location (ScribeScript/playlist resolved)
                const destLocation = props.locations?.[targetId];
                const travelSoundUrl = resolveAudioRef(destLocation?.travelSoundId, character?.qualities ?? {});
                if (travelSoundUrl) playSample(travelSoundUrl);
                if (data.newLocation) {
                    setLocation(data.newLocation);
                    setCharacter(prev => prev ? { ...prev, currentLocationId: data.currentLocationId, opportunityHands: data.handCleared ? {} : prev.opportunityHands } : null);
                    if (data.handCleared) setHand([]);

                    // Guests skip the server-side must-event check on
                    // refresh, so re-evaluate autofires at the destination.
                    if (isGuestMode && character) {
                        const arrivalId = data.currentLocationId || targetId;
                        const autofire = findEligibleAutofire(renderEngineRef.current, props.storyletDefs, arrivalId);
                        if (autofire) {
                            showEvent(autofire.id);
                            setTimeout(() => setIsTransitioning(false), 300);
                            return;
                        }
                    }
                }
                router.refresh();
                setTimeout(() => setIsTransitioning(false), 300);
            } else {
                setAlertState({ isOpen: true, title: "Travel Failed", message: data.error });
                setIsTransitioning(false); 
            }
        } catch(e) { console.error("Travel failed:", e); setAlertState({ isOpen: true, title: "Travel Error", message: "A network error occurred." }); setIsTransitioning(false); } 
    }, [character, props.storyId, activeEvent, router, isGuestMode, props.storyletDefs, showEvent]);

    const handleExit = useCallback(() => {
        window.location.href = `/play/${props.storyId}?menu=true`;
    }, [props.storyId]);

    const handleOpenMarket = useCallback(() => {
        if (activeEvent) return;
        setShowMarket(true);
    }, [activeEvent]);

    const mergedQualityDefs = useMemo(() => ({
        ...props.qualityDefs,
        ...(character?.dynamicQualities || {})
    }), [props.qualityDefs, character?.dynamicQualities]);

    const worldConfig: WorldConfig = useMemo(() => ({
        settings: props.settings, 
        qualities: mergedQualityDefs, 
        decks: props.deckDefs,
        locations: props.locations, 
        regions: props.regions, 
        images: props.imageLibrary,
        categories: props.categories || {}, 
        char_create: {}, 
        markets: props.markets,
        instruments: props.instruments || {},
        music: props.musicTracks || {},
    }), [props.settings, mergedQualityDefs, props.deckDefs, props.locations, props.regions, props.imageLibrary, props.categories, props.markets, props.instruments, props.musicTracks]);

    const renderEngine = useMemo(() => 
        new GameEngine(
            character?.qualities || {}, 
            worldConfig, 
            character?.equipment || {}, 
            props.worldState, 
            props.isPlaytesting ? handleLog : undefined
        ),
        [character?.qualities, worldConfig, character?.equipment, props.worldState, props.isPlaytesting, handleLog]
    );

    // Ref mirror of renderEngine so callbacks declared before it (travel,
    // guest bootstrap) can evaluate conditions without stale-closure games.
    const renderEngineRef = useRef<GameEngine>(renderEngine);
    useEffect(() => { renderEngineRef.current = renderEngine; }, [renderEngine]);

    useEffect(() => {
        if (!character || !activeEvent || activeResolution || isLoading ||
            !isExpiredHeldEvent(character, activeEvent, renderEngine)) return;

        const autofire = findEligibleAutofire(renderEngine, props.storyletDefs, character.currentLocationId);
        setActiveEvent(autofire);
        setEventSource('story');
        setCharacter(prev => prev?.currentStoryletId === activeEvent.id
            ? { ...prev, currentStoryletId: autofire?.id ?? '' }
            : prev);
    }, [character, activeEvent, activeResolution, isLoading, renderEngine, props.storyletDefs]);

    const getBaseCatName = (catRaw: string) => {
        const cat = catRaw.trim();
        const m = cat.match(/^(.+?)\s*\*(?:\s*\d+)?$/);
        return m ? m[1] : cat;
    };

    const visibleEquipCategories = useMemo(() => {
        const allCats = props.settings.equipCategories || [];
        if (!props.categories) return allCats;
        return allCats.filter(catRaw => {
            const baseName = getBaseCatName(catRaw);
            const catDef = props.categories[baseName];
            if (!catDef?.visible_if) return true;
            return renderEngine.evaluateCondition(catDef.visible_if);
        });
    }, [props.settings.equipCategories, props.categories, renderEngine]);

    const lockedEquipCategories = useMemo(() => {
        if (!props.categories) return [];
        return (props.settings.equipCategories || [])
            .map(catRaw => getBaseCatName(catRaw))
            .filter(baseName => {
                const catDef = props.categories[baseName];
                if (!catDef?.unlock_if) return false;
                return !renderEngine.evaluateCondition(catDef.unlock_if);
            });
    }, [props.settings.equipCategories, props.categories, renderEngine]);

    const deckIds = useMemo(() =>
        location?.deck ? location.deck.split(',').map(s => s.trim()).filter(Boolean) : [],
        [location?.deck]
    );
    
    useEffect(() => {
        const checkDevice = () => { setIsMobile(window.innerWidth <= 900); };
        checkDevice();
        window.addEventListener('resize', checkDevice);
        return () => window.removeEventListener('resize', checkDevice);
    }, []);

    useEffect(() => { setIsMounted(true); }, []);
    
    useEffect(() => {
        if (logQueue.current.length > 0) {
            setLogs(prev => [...prev, ...logQueue.current.map(log => ({ ...log, timestamp: Date.now() }))]);
            logQueue.current = [];
        }
    }, [character, location, activeEvent, activeResolution]);
    
     useEffect(() => {
        if (isGuestMode && !props.initialCharacter && !props.isMenu) {
            const localKey = `chronicle_guest_${props.storyId}`;
            const stored = localStorage.getItem(localKey);

            if (stored) {
                try {
                    const parsed = JSON.parse(stored);
                    if (parsed.currentLocationId && props.locations[parsed.currentLocationId]) {
                        setLocation(props.locations[parsed.currentLocationId]);
                    }

                    // Guests have no server render to run the must-event
                    // check, so evaluate autofires client-side on entry.
                    const guestConfig: WorldConfig = {
                        settings: props.settings,
                        qualities: { ...props.qualityDefs, ...(parsed.dynamicQualities || {}) },
                        decks: props.deckDefs,
                        locations: props.locations,
                        regions: props.regions,
                        images: props.imageLibrary,
                        categories: props.categories || {},
                        char_create: {},
                        markets: props.markets,
                        instruments: props.instruments || {},
                        music: props.musicTracks || {}
                    };
                    const guestEngine = new GameEngine(
                        parsed.qualities || {},
                        guestConfig,
                        parsed.equipment || {},
                        props.worldState
                    );
                    const savedCard = props.opportunityDefs[parsed.currentStoryletId];
                    const expired = savedCard && isExpiredHeldEvent(parsed, savedCard, guestEngine);
                    if (expired) parsed.currentStoryletId = '';
                    setCharacter(parsed);
                    setHand((Object.values(parsed.opportunityHands ?? {}) as string[][]).flat()
                        .map(id => props.opportunityDefs[id]).filter(Boolean));
                    const nextEvent = parsed.currentStoryletId
                        ? savedCard
                        : findEligibleAutofire(guestEngine, props.storyletDefs, parsed.currentLocationId);
                    if (nextEvent) {
                        setEventSource('story');
                        setActiveResolution(null);
                        setActiveEvent(nextEvent);
                    }
                } catch (e) { console.error("Guest load error", e); }
            }
        }
    }, [isGuestMode, props.storyId, props.initialCharacter, props.locations, props.isMenu, props.opportunityDefs]);

    useEffect(() => {
        if (isGuestMode && character) {
            const localKey = `chronicle_guest_${props.storyId}`;
            localStorage.setItem(localKey, JSON.stringify(character));
        }
    }, [isGuestMode, character, props.storyId]);

    // Keep qualitiesRef current so interval callbacks always use fresh values.
    useEffect(() => {
        qualitiesRef.current = character?.qualities ?? {};
    }, [character?.qualities]);
    
    useEffect(() => {
        if (!isGuestMode && !props.initialCharacter) {
             const localKey = `chronicle_guest_${props.storyId}`;
             const stored = localStorage.getItem(localKey);
             if (stored) {
                 const doMigrate = async () => {
                     try {
                        const res = await fetch('/api/character/migrate-guest', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ storyId: props.storyId, guestCharacter: JSON.parse(stored) })
                        });
                        if ((await res.json()).success) {
                            localStorage.removeItem(localKey);
                            window.location.reload();
                        }
                     } catch(e) {}
                 };
                 doMigrate();
             }
        }
    }, [isGuestMode, props.initialCharacter, props.storyId]);
    
    useEffect(() => {
        if (!character || !location) return;
        if (character.currentLocationId !== location.id) {
            const newLoc = props.locations[character.currentLocationId];
            if (newLoc) {
                setIsTransitioning(true);
                setTimeout(() => {
                    setLocation(newLoc);
                    setTimeout(() => setIsTransitioning(false), 500); 
                }, 150);
            }
        }
    }, [character, location, props.locations]);
    
    useEffect(() => {
        // Clear any existing playlist cycle timer.
        if (cycleIntervalRef.current) {
            clearInterval(cycleIntervalRef.current);
            cycleIntervalRef.current = null;
        }

        // Resolve best music playlist: location → region → world default.
        // Each field may be a plain ID, a comma-separated playlist, or a ScribeScript expression.
        const qualities = qualitiesRef.current;
        const locRef = location?.musicTrackId;
        const regionId = location?.regionId;
        const regionRef = regionId ? props.regions?.[regionId]?.musicTrackId : undefined;
        const worldRef = props.settings?.defaultMusicTrackId;

        const locList = resolveAudioRefList(locRef, qualities);
        const regionList = resolveAudioRefList(regionRef, qualities);
        const worldList = resolveAudioRefList(worldRef, qualities);
        const menuList = inCharacterMenu ? resolveAudioRefList(props.settings.menuMusicTrackId, qualities) : [];
        const playlist = [menuList, locList, regionList, worldList]
            .map(list => list.filter(id => props.musicTracks?.[id]))
            .find(list => list.length) ?? [];

        const fadeDuration = props.settings?.musicFadeDuration ?? 0;

        if (playlist.length === 0) {
            stopMusic();
            setCurrentMusicTrackId(null);
            playlistRef.current = [];
            return;
        }

        playlistRef.current = playlist;
        playlistIndexRef.current = 0;
        setCurrentMusicTrackId(playlist[0]);
        if (musicMuted) return;

        const playTrackAtIndex = (index: number) => {
            const id = playlistRef.current[index];
            if (!id || !props.musicTracks?.[id]) return;
            const t = props.musicTracks[id];
            setCurrentMusicTrackId(id);
            const isLigature = t.source?.trimStart().startsWith('[');
            if (isLigature) {
                stopStrudelTrack(fadeDuration);
                playTrack(t.source, props.instruments ? Object.values(props.instruments) : [], qualitiesRef.current);
            } else {
                stop();
                playStrudelTrack(t.source, qualitiesRef.current, {}, fadeDuration);
            }
        };

        playTrackAtIndex(0);

        // Cycle through multi-track playlists every 3 minutes.
        if (playlist.length > 1) {
            cycleIntervalRef.current = setInterval(() => {
                const next = (playlistIndexRef.current + 1) % playlistRef.current.length;
                playlistIndexRef.current = next;
                playTrackAtIndex(next);
            }, 3 * 60 * 1000);
        }

        return () => {
            if (cycleIntervalRef.current) {
                clearInterval(cycleIntervalRef.current);
                cycleIntervalRef.current = null;
            }
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location?.id, inCharacterMenu, musicMuted]);

    // Debounced quality-change effect: re-evaluate ScribeScript in the current Strudel track.
    // Uses a ref to avoid re-creating the timeout on every render.
    const qualityUpdateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => {
        if (!character?.qualities) return;
        if (qualityUpdateTimerRef.current) clearTimeout(qualityUpdateTimerRef.current);
        qualityUpdateTimerRef.current = setTimeout(() => {
            updateStrudelQualities(character.qualities);
        }, 3000); // 3-second debounce — avoids restarting on every individual quality tick
        return () => {
            if (qualityUpdateTimerRef.current) clearTimeout(qualityUpdateTimerRef.current);
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [character?.qualities]);
    
    useEffect(() => {
        if (!character) return;
        const allContent = [ ...Object.values(props.storyletDefs), ...Object.values(props.opportunityDefs) ];
        const newStates = getDeckStates(character, worldConfig, allContent);
        setDeckStates(newStates);
    }, [character, worldConfig, props.storyletDefs, props.opportunityDefs]);
    
    useEffect(() => {
        if (!character) return;
        const activeThemeStr = renderEngine.evaluateActiveTheme(props.settings);
        const parts = activeThemeStr.split('|');
        const baseTheme = parts[0];
        const wrapper = document.querySelector('.theme-wrapper') as HTMLElement;
        if (wrapper) {
            wrapper.dataset.theme = baseTheme;
            Object.keys(wrapper.dataset).forEach(k => { if (k !== 'theme') delete wrapper.dataset[k]; });
            for (let i = 1; i < parts.length; i++) {
                const [key, val] = parts[i].split(':');
                if (key && val) wrapper.setAttribute(`data-${key}`, val);
            }
        }
    }, [character?.qualities, props.settings, renderEngine]);
    
    if (isLoading && !character) {
        return <div className="loading-container"><p>Building World...</p></div>;
    }

    const musicActivation = currentMusicTrackId && !musicMuted && musicNeedsActivation && (
        <button type="button" className="option-button" onClick={enableMusic}
            style={{ position: 'fixed', insetInlineEnd: '1rem', bottom: '1rem', zIndex: 9001 }}>
            Enable music
        </button>
    );

    if (!character) {
        return (
            <div data-theme={props.settings.visualTheme || 'default'} className="theme-wrapper" style={{ height: '100vh' }}>
                <CharacterLobby {...props} />
                {musicActivation || (currentMusicTrackId && (
                    <button type="button" className="option-button"
                        onClick={() => setMusicMuted(!musicMuted)}
                        style={{ position: 'fixed', insetInlineEnd: '1rem', bottom: '1rem', zIndex: 9001 }}>
                        {musicMuted ? 'Unmute music' : 'Mute music'}
                    </button>
                ))}
            </div>
        );
    }

    if (!location) return <div>Loading location data...</div>;
    
    const lsConfig = props.settings.livingStoriesConfig;
    const livingStoriesEnabled = lsConfig?.enabled !== false;
    
    let columnLivingStories = null;
    let sidebarLivingStories = null;

    if (livingStoriesEnabled) {
        const hideBecauseEmpty = lsConfig?.hideWhenEmpty && (!character.pendingEvents || character.pendingEvents.length === 0);
        if (!hideBecauseEmpty) {
            const position = isMobile && lsConfig?.position === 'column' ? 'sidebar' : lsConfig?.position;
            const livingStoriesComponent = (
                <LivingStories 
                    pendingEvents={character.pendingEvents || []}
                    qualityDefs={mergedQualityDefs}
                    imageLibrary={props.imageLibrary}
                    settings={props.settings}
                    engine={renderEngine}
                    onAcknowledge={handleAcknowledgeEvent}
                    onSocialRespond={handleSocialRespond}
                />
            );
            if (position === 'column') columnLivingStories = livingStoriesComponent;
            else if (position === 'sidebar' || !position) {
                sidebarLivingStories = <div style={{ padding: '0 1.5rem', marginTop: '1.5rem', borderTop: '1px dashed var(--border-color)' }}>{livingStoriesComponent}</div>;
            }
        }
    }

    const rawRegen = props.settings.regenAmount || 1;
    const evaluatedRegen = parseInt(renderEngine.evaluateText(`{${rawRegen}}`), 10) || 1;
    const displayQualities = renderEngine.getDisplayState();

    const visibleStorylets = Object.values(props.storyletDefs)
        .filter(s => {
            // Skip opportunities (cards) - they should only appear in decks, not as regular storylets
            if ('deck' in s) return false;

            const locs = s.location?.split(',').map((l: string) => l.trim()).filter(Boolean) || [];
            if (locs.length > 0 && !locs.includes(character.currentLocationId)) return false;
            return renderEngine.evaluateCondition(s.visible_if);
        })
        .sort((a, b) => (a.ordering || 0) - (b.ordering || 0));

    const renderedLocation = renderEngine.render(location);
    let renderedActiveEvent = activeEvent ? renderEngine.renderStorylet(activeEvent) : null;
    
    if (renderedActiveEvent && renderedActiveEvent.options) {
        renderedActiveEvent = {
            ...renderedActiveEvent,
            options: renderedActiveEvent.options.filter(opt => renderEngine.evaluateCondition(opt.visible_if))
        };
    }

    const locationMarket = evaluateMarketId(location?.marketId, renderEngine);
    const regionMarket = evaluateMarketId(
        location?.regionId && props.regions[location.regionId]
            ? props.regions[location.regionId].marketId
            : undefined,
        renderEngine
    );
    const activeMarketId = locationMarket || regionMarket || undefined;
    
    const actionQid = props.settings.actionId.replace('$', '');
    const actionState = character.qualities[actionQid];
    const currentActions = (actionState && 'level' in actionState) ? actionState.level : 0;
    
    // Ensure maxActions are ScribeScript evaluated
    const rawMaxActions = props.settings.maxActions ?? 20;
    const maxActions = parseInt(renderEngine.evaluateText(`{${rawMaxActions}}`), 10) || 20;    
    
    const TabBar = () => {
        const showLivingStoriesTab = lsConfig?.position === 'tab' && character?.pendingEvents && character.pendingEvents.length > 0;
        return (
            <div className="tab-bar" style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>

                <button onClick={() => setActiveTab('story')} 
                    data-tab-id="story" 
                    className={`tab-btn ${activeTab === 'story' ? 'active' : ''}`}>
                        Story
                </button>
                <button onClick={() => setActiveTab('possessions')} 
                    data-tab-id="possessions" 
                    className={`tab-btn ${activeTab === 'possessions' ? 'active' : ''}`}>
                        Possessions
                </button>
                <button onClick={() => setActiveTab('profile')} 
                    data-tab-id="profile" 
                    className={`tab-btn ${activeTab === 'profile' ? 'active' : ''}`}>
                        Myself
                </button>

                {livingStoriesEnabled && showLivingStoriesTab && (
                    <button onClick={() => setActiveTab('living')} data-tab-id="living" className={`tab-btn ${activeTab === 'living' ? 'active' : ''}`}>
                        {props.settings.livingStoriesConfig?.title || "Living Stories"}
                    </button>
                )}
            </div>
        );
    };

    const sidebarTab = props.settings.tabLocation === 'sidebar' && !isMobile;

    const buildSidebar = () => {
        const showPortrait = !props.settings.hideProfileIdentity && props.settings.showPortraitInSidebar && !isMobile;
        const portraitShape = props.settings.portraitStyle || 'circle';
        const portraitSize = props.settings.portraitSize || 'medium';
        
        const sizeMap: Record<string, string> = { small: '80px', medium: '150px', large: '250px' };
        const portraitWidth = sizeMap[portraitSize] || '150px';

        const portraitImage = showPortrait ? (
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.5rem', width: '100%' }}>
                <div 
                    className="profile-portrait" 
                    data-shape={portraitShape}
                    style={{ 
                        width: portraitWidth,
                        maxWidth: '100%',
                        aspectRatio: portraitShape === 'rect' ? '3/4' : '1/1',
                        flexShrink: 0,
                    }} 
                >
                    <GameImage 
                        code={(character.qualities['player_portrait'] as any)?.stringValue || "default_avatar"} 
                        imageLibrary={props.imageLibrary} 
                        type="portrait" 
                        settings={props.settings}
                        shapeOverride={portraitShape}
                        alt="Portrait" 
                        className="w-full h-full object-cover" 
                    />
                </div>
            </div>
        ) : null;

        if (sidebarTab) {
            return (
                <div className="sidebar-wrapper" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                    <div className="sidebar-content-scroll" style={{ overflowY: 'auto' }}>
                        <TabBar /> 
                        
                        {portraitImage && <div style={{ padding: '1rem 0' }}>{portraitImage}</div>}

                        {props.settings.useActionEconomy && (
                            <div className="action-box">
                                <ActionTimer currentActions={currentActions} maxActions={maxActions} lastTimestamp={character.lastActionTimestamp || new Date()} regenIntervalMinutes={props.settings.regenIntervalInMinutes || 10} regenAmount={evaluatedRegen} onRegen={() => {}} />                        
                            </div>
                        )}

                        <CharacterSheet qualities={character.qualities} equipment={character.equipment} qualityDefs={mergedQualityDefs} settings={props.settings} categories={props.categories} engine={renderEngine} showHidden={showHiddenQualities} imageLibrary={props.imageLibrary} />                    
                        {sidebarLivingStories}
                        {props.isPlaytesting && (
                            <div style={{ marginTop: '2rem', padding: '0 1.5rem', borderTop: '1px dashed var(--tool-border)', paddingTop: '1rem', paddingBottom: '2rem' }}>
                                <h4 style={{ color: 'var(--warning-color)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '0.5rem' }}>GM Controls</h4>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', cursor: 'pointer', color: 'var(--tool-text-dim)' }}>
                                        <input type="checkbox" checked={showHiddenQualities} onChange={e => setShowHiddenQualities(e.target.checked)} /> Show Hidden Qualities
                                    </label>
                                    <button onClick={() => setShowInspector(true)} style={{ background: 'var(--tool-bg-input)', color: 'var(--tool-accent)', border: '1px solid var(--tool-border)', padding: '5px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.8rem' }}>Open Character Inspector</button>
                                    <button onClick={() => setShowLogger(prev => !prev)} style={{ background: showLogger ? 'var(--tool-accent)' : 'var(--tool-bg-input)', color: showLogger ? 'var(--tool-text-header)' : 'var(--tool-accent)', border: '1px solid var(--tool-border)', padding: '5px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.8rem' }}>{showLogger ? 'Hide Live Log' : 'Show Live Log'}</button>
                                </div>
                            </div>
                        )}
                    </div>
                    <div className="sidebar-footer">
                        <button onClick={handleExit} className="switch-char-btn">← Switch Character</button>
                        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                            <button
                                onClick={() => setShowAudioSettings(true)}
                                title="Audio Settings"
                                style={{ background: 'transparent', border: '1px solid var(--border-light)', color: 'var(--text-secondary)', borderRadius: '4px', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}
                            >
                                <VolumeIcon width={16} height={16} />
                            </button>
                            <ZoomControls />
                        </div>
                    </div>
                </div>
            );
        }
        return (
            <div className="sidebar-wrapper" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                <div className="sidebar-header">
                    <WalletHeader qualities={character.qualities} qualityDefs={mergedQualityDefs} settings={props.settings} imageLibrary={props.imageLibrary} />
                </div>
                <div className="sidebar-content-scroll" style={{ flex: 1, overflowY: 'auto', padding: '1.5rem' }}>
                    
                    {portraitImage}

                    {props.settings.useActionEconomy && (
                        <div className="action-box">
                                <ActionTimer 
                                    currentActions={currentActions} 
                                    maxActions={maxActions} 
                                    lastTimestamp={character.lastActionTimestamp || new Date()} 
                                    regenIntervalMinutes={props.settings.regenIntervalInMinutes || 10} 
                                    regenAmount={evaluatedRegen} 
                                    onRegen={() => {}} 
                                />                      
                        </div>
                    )}
                    <CharacterSheet qualities={character.qualities} equipment={character.equipment} qualityDefs={mergedQualityDefs} settings={props.settings} categories={props.categories} engine={renderEngine} showHidden={showHiddenQualities} imageLibrary={props.imageLibrary} />
                    {sidebarLivingStories}
                    {props.isPlaytesting && (
                        <div style={{ marginTop: '2rem', borderTop: '1px dashed var(--tool-border)', paddingTop: '1rem', paddingBottom: '2rem' }}>
                           <h4 style={{ color: 'var(--warning-color)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '0.5rem' }}>GM Controls</h4>
                           <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                               <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', cursor: 'pointer', color: 'var(--tool-text-dim)' }}>
                                   <input type="checkbox" checked={showHiddenQualities} onChange={e => setShowHiddenQualities(e.target.checked)} /> Show Hidden Qualities
                               </label>
                               <button onClick={() => setShowInspector(true)} style={{ background: 'var(--tool-bg-input)', color: 'var(--tool-accent)', border: '1px solid var(--tool-border)', padding: '5px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.8rem' }}>Open Character Inspector</button>
                           </div>
                        </div>
                    )}
                </div>
                <div className="sidebar-footer" style={{ padding: '1rem', borderTop: '1px solid var(--border-color)' }}>
                    <button onClick={handleExit} className="switch-char-btn">← Switch Character</button>
                    <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                        <button
                            onClick={() => setShowAudioSettings(true)}
                            title="Audio Settings"
                            style={{ background: 'transparent', border: '1px solid var(--border-light)', color: 'var(--text-secondary)', borderRadius: '4px', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}
                        >
                            <VolumeIcon width={16} height={16} />
                        </button>
                        <ZoomControls />
                    </div>
                </div>
            </div>
        );
    };

    const buildMainContent = () => {
        const headerStyle = props.settings.locationHeaderStyle || 'standard';
        const isBannerMode = headerStyle === 'banner';
        // @ts-ignore
        const imageCode = renderedLocation?.imageId || renderedLocation?.image;
        let innerContent = null;

        const renderHeader = () => {
            if (headerStyle === 'hidden') return null;
            const canTravel = !activeEvent;
            if (isBannerMode) {
                return (
                    <div className={`location-wrapper mode-banner`}>
                        {imageCode && (
                            <div className="banner-bg-layer">
                                <GameImage code={imageCode} type="location" imageLibrary={props.imageLibrary} className="banner-img" evaluateText={(t) => renderEngine.evaluateText(t)} />
                            </div>
                        )}
                        <LocationHeader location={renderedLocation!} imageLibrary={props.imageLibrary} onOpenMap={canTravel ? () => setShowMap(true) : undefined} onOpenMarket={activeMarketId ? handleOpenMarket : undefined} styleMode={headerStyle} />
                    </div>
                );
            }
            return (
                <div className="location-header-wrapper">
                    <LocationHeader location={renderedLocation!} imageLibrary={props.imageLibrary} onOpenMap={canTravel ? () => setShowMap(true) : undefined} onOpenMarket={activeMarketId ? handleOpenMarket : undefined} styleMode={headerStyle} />
                </div>
            );
        };

        if (activeTab === 'profile') {
            innerContent = (
                <div className="content-panel">
                    <ProfilePanel qualities={displayQualities} qualityDefs={mergedQualityDefs} imageLibrary={props.imageLibrary} categories={props.categories} settings={props.settings} showHidden={showHiddenQualities} />
                </div>
            );
        } else if (activeTab === 'possessions') {
            innerContent = (
                <div className="content-panel">
                    <Possessions 
                        qualities={character.qualities} 
                        equipment={character.equipment} 
                        qualityDefs={mergedQualityDefs} 
                        equipCategories={visibleEquipCategories}
                        lockedEquipCategories={lockedEquipCategories}
                        categories={props.categories}
                        onUpdateCharacter={handleCharacterUpdate} 
                        onUseItem={(id) => { if (!activeEvent) showEvent(id, 'item'); }} 
                        onRequestTabChange={(tab) => setActiveTab(tab)} 
                        storyId={props.storyId} 
                        imageLibrary={props.imageLibrary} 
                        settings={props.settings} 
                        engine={renderEngine} 
                        showHidden={showHiddenQualities}
                        onAutofire={(id) => { setActiveTab('story'); showEvent(id, 'story'); }}
                        isGuestMode={isGuestMode}
                        character={character}
                    />
                </div>
            );
        } else if (activeTab === 'living') {
            innerContent = (
                <div className="content-panel">
                    <LivingStories 
                        pendingEvents={character?.pendingEvents || []} 
                        qualityDefs={mergedQualityDefs} 
                        imageLibrary={props.imageLibrary} 
                        settings={props.settings} 
                        engine={renderEngine} 
                        onAcknowledge={handleAcknowledgeEvent} 
                        onSocialRespond={handleSocialRespond}
                    />
                </div>
            );
        } else if (isLoading) {
            innerContent = <div className="loading-container"><p>Loading...</p></div>;
        } else if (showMarket && activeMarketId) {
            innerContent = (
                <div className="content-panel">
                    <MarketInterface
                        market={props.markets[activeMarketId]!}
                        qualities={character.qualities}
                        qualityDefs={mergedQualityDefs}
                        imageLibrary={props.imageLibrary}
                        settings={props.settings}
                        onClose={() => setShowMarket(false)}
                        onUpdate={handleQualitiesUpdate}
                        storyId={props.storyId}
                        characterId={character.characterId}
                        worldState={props.worldState}
                        equipment={character.equipment}
                    />
                </div>
            );
        } else if (activeEvent) { 
            const showHeaderInStorylet = props.settings.showHeaderInStorylet === true;
            innerContent = (
                <div className="event-view">
                    {showHeaderInStorylet && renderHeader()}
                    <StoryletDisplay
                        eventData={activeEvent}
                        qualities={character.qualities}
                        resolution={activeResolution}
                        onResolve={setActiveResolution}
                        onFinish={handleEventFinish}
                        onQualitiesUpdate={handleQualitiesUpdate}
                        onCardPlayed={handleCardPlayed}
                        qualityDefs={mergedQualityDefs}
                        storyletDefs={props.storyletDefs}
                        opportunityDefs={props.opportunityDefs}
                        settings={props.settings}
                        imageLibrary={props.imageLibrary}
                        categories={props.categories}
                        storyId={props.storyId}
                        characterId={character.characterId}
                        engine={renderEngine}
                        isPlaytesting={props.isPlaytesting}
                        onLog={props.isPlaytesting ? handleLog : undefined}
                        eventSource={eventSource}
                        isGuestMode={isGuestMode}
                        character={character}
                        onPlaySound={playSample}
                        defaultClickSoundUrl={props.settings.defaultClickSoundUrl}
                        defaultSoundUrl={props.settings.defaultSoundUrl}
                        defaultPassSoundUrl={props.settings.defaultPassSoundUrl}
                        defaultFailSoundUrl={props.settings.defaultFailSoundUrl}
                    />
                </div>
            );
        } else {
            innerContent = (
                <div className="hub-view">
                    {renderHeader()}
                    {visibleStorylets.length > 0 && (
                        <div className="storylet-feed" style={{ marginTop: '2rem' }}>
                            <LocationStorylets
                                storylets={visibleStorylets}
                                onStoryletClick={showEvent}
                                qualities={character.qualities}
                                qualityDefs={mergedQualityDefs}
                                imageLibrary={props.imageLibrary}
                                settings={props.settings}
                                engine={renderEngine}
                                location={props.locations[character.currentLocationId]}
                            />
                        </div>
                    )}
                    {deckIds.map(deckId => {
                        const deckDef = props.deckDefs[deckId];
                        if (!deckDef) return null;
                        const handVal = renderEngine.evaluateText(`{${deckDef.hand_size || 3}}`);
                        const deckVal = renderEngine.evaluateText(`{${deckDef.deck_size || 0}}`);
                        const stats = { handSize: parseInt(handVal, 10) || 3, deckSize: parseInt(deckVal, 10) || 0 };
                        const currentCharges = character.deckCharges?.[deckId] ?? stats.deckSize;
                        const cardsInHand = hand.filter(c => c.deck === deckId);
                        const deckState = deckStates[deckId];
                        const hasCandidates = deckState?.hasCandidates ?? false;
                        const alwaysShow = deckDef.always_show; 
                        const shouldShow = alwaysShow || (deckState?.isVisible ?? false) || cardsInHand.length > 0;
                        if (!shouldShow) return null;
                        const deckTitle = deckDef.name || "Opportunities";
                        return (
                            <div key={deckId} className="storylet-feed" style={{ marginTop: '3rem' }}>
                                <h3 style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem', marginBottom: '1rem', color: 'var(--text-highlight)', textTransform: 'uppercase', fontSize: '1.1rem', letterSpacing: '1px' }}>
                                    {renderEngine.evaluateText(deckTitle)}
                                </h3>
                                <OpportunityHand
                                    hand={hand.filter(c => c.deck === deckId && !isExpiredOpportunity(c, renderEngine))}
                                    hasCandidates={hasCandidates} 
                                    onCardClick={showEvent} 
                                    onDrawClick={() => handleDrawForDeck(deckId)} 
                                    onDiscard={(cardId) => handleDiscard(deckId, cardId)} 
                                    onRegen={handleDeckRegen} 
                                    actionTimestamp={character.lastActionTimestamp} 
                                    isLoading={isLoading} 
                                    qualities={character.qualities} 
                                    qualityDefs={mergedQualityDefs} 
                                    imageLibrary={props.imageLibrary} 
                                    character={character} 
                                    locationDeckId={deckId} 
                                    deckDefs={props.deckDefs} 
                                    settings={props.settings} 
                                    currentDeckStats={stats} 
                                    engine={renderEngine} 
                                />
                            </div>
                        );
                    })}
                </div>
            );
        }
        const contentWithLivingStories = columnLivingStories ? (
            <div style={{ display: 'flex', gap: '2rem', alignItems: 'flex-start' }}>
                <div style={{ flex: '1', minWidth: 0 }}>{innerContent}</div>
                <div style={{ width: '320px', flexShrink: 0, marginTop: '2rem' }}>{columnLivingStories}</div>
            </div>
        ) : innerContent;

        if (!sidebarTab) {
            return (
                <div className="main-content-wrapper">
                    <div className="tab-container" style={{ marginBottom: '2rem' }}><TabBar /></div>
                    {contentWithLivingStories}
                </div>
            );
        } else {
            return (
                <div className="main-content-wrapper">
                    {contentWithLivingStories}
                </div>
            );
        }
    };
    
    const renderLayout = () => {
        const canTravel = !activeEvent;
        const hasRightColumn = !!columnLivingStories;
        const layoutProps: any = {
            sidebarContent: buildSidebar(),
            mainContent: buildMainContent(),
            settings: props.settings,
            location: renderedLocation!,
            imageLibrary: props.imageLibrary,
            onExit: handleExit,
            onOpenMap: canTravel ? () => setShowMap(true) : undefined,
            onOpenMarket: handleOpenMarket,
            currentMarketId: activeMarketId,
            isTransitioning: isTransitioning,
            hasRightColumn: hasRightColumn 
        };
        switch (props.settings.layoutStyle) {
            case 'london': return <LondonLayout {...layoutProps} />;
            case 'elysium': return <ElysiumLayout {...layoutProps} />; 
            case 'tabletop': return <TabletopLayout {...layoutProps} />;
            case 'cinematic': return <CinematicLayout {...layoutProps} />;
            default: return <NexusLayout {...layoutProps} />;
        }
    };

    return ( 
        <div data-theme={props.settings.visualTheme || 'default'} className="theme-wrapper" style={{ minHeight: '100vh', backgroundColor: 'var(--bg-main)' }}>
            <ToastProvider>
                {!character.ended && isGuestMode && (
                    <div style={{ background: 'var(--accent-primary)', color: '#fff', padding: '0.5rem', textAlign: 'center', fontSize: '0.9rem', position: 'sticky', top: 0, zIndex: 40 }}>
                        Playing as Guest. Progress saved locally. 
                        <Link href={`/register?callbackUrl=/play/${props.storyId}`} style={{ color: '#fff', fontWeight: 'bold', marginLeft: '10px', textDecoration: 'underline' }}>
                            Create Account to Save
                        </Link>
                    </div>
                )}
                {alertState && (
                    <GameModal 
                        isOpen={alertState.isOpen}
                        title={alertState.title}
                        message={alertState.message}
                        onConfirm={() => setAlertState(null)}
                        onClose={() => setAlertState(null)}
                        confirmLabel="Dismiss"
                    />
                )}
                
                {character.ended && !activeResolution
                    ? <EndingScreen character={character} storyId={props.storyId} isGuestMode={isGuestMode} />
                    : renderLayout()}

                {/* Music widget — shown whenever a music track is resolved for the current location/region/world */}
                {isMounted && (() => {
                    const track = currentMusicTrackId ? props.musicTracks?.[currentMusicTrackId] : undefined;
                    if (!track) return null;
                    const isStrudel = !track.source?.trimStart().startsWith('[');
                    if (!isStrudel) return null;
                    return createPortal(
                        <div className="player-music-widget" style={{
                            position: 'fixed',
                            bottom: '1rem',
                            right: '1rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            background: 'rgba(0,0,0,0.7)',
                            backdropFilter: 'blur(6px)',
                            border: '1px solid rgba(255,255,255,0.12)',
                            borderRadius: '999px',
                            padding: '0.3rem 0.75rem 0.3rem 0.5rem',
                            fontSize: '0.72rem',
                            color: musicMuted ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.7)',
                            userSelect: 'none',
                        }}>
                            <span style={{ display: 'flex', alignItems: 'center' }}>{musicMuted ? <MuteIcon width={14} height={14} /> : isStrudelPlaying ? '♪' : '♩'}</span>
                            <span style={{ maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {track.name || currentMusicTrackId}
                            </span>
                            {!musicMuted && (isStrudelPlaying ? (
                                <button
                                    onClick={() => stopStrudelTrack()}
                                    title="Stop music"
                                    style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.5)', cursor: 'pointer', padding: '0 0.2rem', fontSize: '0.85rem', lineHeight: 1 }}
                                >
                                    ⏹
                                </button>
                            ) : (
                                <button
                                    onClick={() => playStrudelTrack(track.source, character?.qualities ?? {})}
                                    title="Play music"
                                    style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.5)', cursor: 'pointer', padding: '0 0.2rem', fontSize: '0.85rem', lineHeight: 1 }}
                                >
                                    ▶
                                </button>
                            ))}
                            <button
                                onClick={() => setMusicMuted(!musicMuted)}
                                title={musicMuted ? 'Unmute music' : 'Mute music'}
                                style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer', padding: '0 0.2rem', fontSize: '0.75rem', lineHeight: 1 }}
                            >
                                {musicMuted ? <MuteIcon width={12} height={12} /> : <VolumeIcon width={12} height={12} />}
                            </button>
                        </div>,
                        document.body
                    );
                })()}

                {musicActivation}

                {showMap && (
                    <MapModal
                        currentLocationId={character.currentLocationId}
                        locations={props.locations}
                        regions={props.regions}
                        imageLibrary={props.imageLibrary}
                        evaluateCondition={condition => renderEngine.evaluateCondition(condition)}
                        evaluateText={value => renderEngine.evaluateText(value)}
                        onTravel={handleTravel}
                        onClose={() => setShowMap(false)}
                    />
                )}

                <AudioSettingsModal isOpen={showAudioSettings} onClose={() => setShowAudioSettings(false)} />
                
                {isMounted && props.isPlaytesting && showInspector && character && createPortal(
                    <CharacterInspector 
                        characterId={character.characterId}
                        storyId={props.storyId}
                        worldQualities={mergedQualityDefs}
                        settings={props.settings}
                        onClose={() => setShowInspector(false)}
                    />,
                    document.body 
                )}
                {isMounted && props.isPlaytesting && showLogger && createPortal(
                <div data-theme="default">
                    <PlaytestLogger logs={logs} onClear={() => setLogs([])} />
                </div>,
                document.body
            )}
            </ToastProvider>
        </div>
    );
}
