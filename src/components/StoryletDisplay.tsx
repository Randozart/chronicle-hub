'use client';

import type { EndingAwards } from '@/engine/models';

import { Storylet, PlayerQualities, ResolveOption, Opportunity, QualityDefinition, QualityChangeInfo, WorldSettings, ImageDefinition, CategoryDefinition, CharacterDocument, CharacterEnding } from '@/engine/models';
import { useState } from 'react';
import { evaluateText, evaluateCondition, getChallengeDetails } from '@/engine/textProcessor';
import QualityChangeBar from './QualityChangeBar';
import GameImage from './GameImage';
import FormattedText from './FormattedText';
import { GameEngine } from '@/engine/gameEngine';
import { WarningIcon, WrenchIcon } from '@/components/icons/Icons';
import { formatLockReason } from '@/utils/lockReason';

export type ResolutionState = {
    qualities: PlayerQualities; 
    title: string; 
    body: string; 
    metatext?: string; 
    redirectId?: string; 
    moveToId?: string; 
    image_code?: string;
    wasSuccess?: boolean; 
    skillCheckDetails?: { description: string; };
    qualityChanges: QualityChangeInfo[];
    pendingEvents?: any[];
    equipment?: Record<string, string | null>;
    errors?: string[]; 
    rawEffects?: string;
    resolvedEffects?: string[];
};

interface StoryletDisplayProps {
    eventData: Storylet | Opportunity;
    qualities: PlayerQualities;
    qualityDefs: Record<string, QualityDefinition>;
    storyletDefs: Record<string, Storylet>;
    opportunityDefs: Record<string, Opportunity>;
    settings: WorldSettings;
    
    resolution: ResolutionState | null; 
    onResolve: (res: ResolutionState) => void; 
    
    onFinish: (
        newQualities: PlayerQualities, 
        redirectId?: string, 
        moveToId?: string, 
        newEquipment?: Record<string, string | null>,
        newPendingEvents?: any[]
    ) => void;
    onAccountStateUpdate?: (state: EndingAwards) => void;
    onQualitiesUpdate: (
        newQualities: PlayerQualities,
        newDefinitions?: Record<string, QualityDefinition>,
        newEquipment?: Record<string, string | null>,
        newPendingEvents?: any[],
        updatedHand?: Record<string, string[]>,
        ended?: CharacterEnding
    ) => void;
    
    onCardPlayed?: (cardId: string) => void;
    imageLibrary: Record<string, ImageDefinition>; 
    categories: Record<string, CategoryDefinition>;
    storyId: string;
    characterId: string;
    engine: GameEngine; 
    isPlaytesting?: boolean;
    onLog?: (message: string, type: 'EVAL' | 'COND' | 'FX') => void;
    eventSource?: 'story' | 'item';
    isGuestMode?: boolean;
    character?: CharacterDocument;
    /** Called with the resolved pass/fail sound URL (if any) just before onResolve fires. */
    onPlaySound?: (url: string) => void;
    /** World-level default sound URLs — used when the individual option has no sound configured. */
    defaultClickSoundUrl?: string;
    defaultSoundUrl?: string;
    defaultPassSoundUrl?: string;
    defaultFailSoundUrl?: string;
}

type DisplayOption = ResolveOption & { isLocked: boolean; lockReason: string; skillCheckText: string; chance: number | null; };

export default function StoryletDisplay({ 
    eventData, 
    qualities, 
    resolution, 
    onResolve,  
    onFinish,
    onQualitiesUpdate,
    onAccountStateUpdate,
    qualityDefs,
    storyletDefs,
    opportunityDefs,
    settings,
    onCardPlayed,
    imageLibrary,
    categories,
    storyId,
    characterId,
    engine, 
    isPlaytesting,
    onLog,
    eventSource = 'story',
    isGuestMode,
    character,
    onPlaySound,
    defaultClickSoundUrl,
    defaultSoundUrl,
    defaultPassSoundUrl,
    defaultFailSoundUrl,
}: StoryletDisplayProps) {
    const [isLoading, setIsLoading] = useState(false);
    const [showDebug, setShowDebug] = useState(false);
    const [showHidden, setShowHidden] = useState(false);
    const [socialPicker, setSocialPicker] = useState<ResolveOption | null>(null);
    const [socialCandidates, setSocialCandidates] = useState<{ characterId: string; name: string }[]>([]);
    const [candidatesLoading, setCandidatesLoading] = useState(false);
    
    const storylet = eventData;

    const evalText = (text: string | undefined) => {
        return engine.evaluateText(text, { qid: storylet.id, state: qualities[storylet.id] });
    };

    // Evaluate tags, resolving any ScribeScript expressions within them
    const getEffectiveTags = (): string[] => {
        const rawTags = storylet.tags || [];
        return rawTags.map(tag => {
            if (tag.includes('{')) {
                return evalText(tag).trim();
            }
            return tag;
        }).filter(Boolean);
    };
    const effectiveTags = getEffectiveTags();

    const openSocialPicker = (option: ResolveOption) => {
        if (isGuestMode) {
            alert('Social actions require a registered account.');
            return;
        }
        setSocialPicker(option);
        setSocialCandidates([]);
        setCandidatesLoading(true);
        fetch(`/api/social/candidates?storyId=${storyId}&characterId=${characterId}&storyletId=${storylet.id}&optionId=${option.id}`)
            .then(res => res.json())
            .then(data => {
                if (data.success) setSocialCandidates(data.candidates || []);
                else alert(data.error || 'Could not load targets.');
            })
            .catch(() => alert('Could not load targets.'))
            .finally(() => setCandidatesLoading(false));
    };

    const handleOptionClick = async (option: ResolveOption, targetCharacterId?: string) => {
        if (isLoading) return;
        if (option.social && !targetCharacterId) {
            openSocialPicker(option);
            return;
        }
        // Play the immediate action sound (sword slash, spell cast, etc.) — falls back to world default
        const clickSound = option.clickSoundId || defaultClickSoundUrl;
        if (onPlaySound && clickSound) onPlaySound(clickSound);
        setIsLoading(true);
        setSocialPicker(null);
        try {
            const response = await fetch('/api/resolve', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ storyletId: storylet.id, optionId: option.id, storyId, characterId, guestState: isGuestMode ? character : undefined, targetCharacterId })
            });

            if (!response.ok) {
                const rejected = await response.json().catch(() => ({}));
                if (response.status === 409 && rejected.redirectId) {
                    onFinish(qualities, rejected.redirectId);
                    return;
                }
                if (rejected.expiredOpportunity) {
                    onFinish(rejected.newQualities, undefined, undefined, rejected.equipment, rejected.pendingEvents);
                    return;
                }
                console.error('Resolve rejected:', response.status, rejected);
                alert(rejected.error || 'That door is stuck. Try again.');
                return;
            }

            const data = await response.json();
            
            if (data.error && !data.result) {
                 alert(`Critical Error: ${data.error}\n${data.details}`);
                 setIsLoading(false);
                 return;
            }

            if (onLog && data.result) {
                if (data.result.resolvedEffects && Array.isArray(data.result.resolvedEffects)) {
                    data.result.resolvedEffects.forEach((logLine: string) => {
                        onLog(`[SERVER] ${logLine}`, 'FX');
                    });
                }
                
                if (data.result.errors && Array.isArray(data.result.errors)) {
                    data.result.errors.forEach((err: string) => {
                        onLog(`[SERVER ERROR] ${err}`, 'FX');
                    });
                }
            }

            if (data.accountState) onAccountStateUpdate?.(data.accountState);
            onQualitiesUpdate(data.newQualities, data.newDefinitions, data.equipment, data.pendingEvents, data.updatedHand, data.ended);
            
            if (onCardPlayed && 'deck' in eventData) {
                onCardPlayed(eventData.id);
            }

            const isInstant = option.tags?.includes('instant_redirect');

            // Play resolution sound — guaranteed options use soundId, challenged options use pass/fail
            if (onPlaySound) {
                let soundUrl: string | undefined;
                if (!option.challenge) {
                    soundUrl = (option as any).soundId || defaultSoundUrl;
                } else {
                    const isSuccess = data.result?.wasSuccess !== false;
                    soundUrl = isSuccess
                        ? (option.passSoundId || defaultPassSoundUrl)
                        : (option.failSoundId || defaultFailSoundUrl);
                }
                if (soundUrl) onPlaySound(soundUrl);
            }

            if (isInstant) {
                onFinish(data.newQualities, data.result.redirectId, data.result.moveToId, data.equipment, data.pendingEvents);
            } else {
                onResolve({
                    ...data.result,
                    image_code: option.image_code,
                    qualities: data.newQualities,
                    pendingEvents: data.pendingEvents,
                    equipment: data.equipment
                });
            }
        } catch (error) {
            console.error("API Error:", error);
            alert("Network or Server Error occurred.");
        } finally {
            setIsLoading(false);
        }
    };

    const handleContinue = () => {
        if (!resolution) return;
        onFinish(resolution.qualities, resolution.redirectId, resolution.moveToId, resolution.equipment, resolution.pendingEvents);
    };

    const disableReturn = effectiveTags.includes('no_return');
    const getReturnTarget = (): string | null | undefined => {
        if (disableReturn) return null;
        const explicitReturn = storylet.return;
        if (explicitReturn) {
            // Check both storylets and opportunities for the return target
            const target = storyletDefs[explicitReturn] || opportunityDefs[explicitReturn];
            if (target) {
                const isVisible = evaluateCondition(target.visible_if, qualities, qualityDefs, null, 0, {}, undefined, undefined, 0, engine.scopes);
                const isUnlocked = evaluateCondition(target.unlock_if, qualities, qualityDefs, null, 0, {}, undefined, undefined, 0, engine.scopes);
                if (!isVisible || !isUnlocked) return undefined;
                return explicitReturn;
            }
            return undefined;
        }
        return undefined;
    };

    const returnTargetId = getReturnTarget();
    const returnTargetName = returnTargetId ? (storyletDefs[returnTargetId]?.name || opportunityDefs[returnTargetId]?.name) : null;

   if (resolution) {
        const canDebug = isPlaytesting && ((resolution.errors && resolution.errors.length > 0) || resolution.rawEffects !== undefined);
        const postResolutionQualities = resolution.qualities;
        const evalResultText = (text: string | undefined) => {
            return evaluateText(text, postResolutionQualities, qualityDefs, null, 0, {}, undefined, undefined, 0, undefined, engine.scopes);
        };
        const imageCode = resolution.image_code || storylet.image_code || "";
        
        const changes = resolution.qualityChanges || [];
        const challengeOutcome = resolution.skillCheckDetails?.description && typeof resolution.wasSuccess === 'boolean'
            ? (resolution.wasSuccess ? 'success' : 'failure')
            : null;

        return (
            <div className="storylet-container">
                <div className="storylet-main-content">
                    {imageCode && ( 
                        <div className="storylet-image-frame storylet-image-container"> 
                            <GameImage 
                                code={imageCode} 
                                imageLibrary={imageLibrary} 
                                type="storylet"
                                alt={storylet.name}
                                className="storylet-image"
                                evaluateText={evalResultText} 
                                settings={settings}
                            />
                        </div>
                    )}
                    <div className="storylet-text-content">
                        <h1><FormattedText text={resolution.title} /></h1>
                        {challengeOutcome && (
                            <p className={`result-title ${challengeOutcome}`} role="status">
                                {challengeOutcome === 'success' ? 'Success' : 'Failure'}
                            </p>
                        )}
                        <div className="storylet-text">
                            <FormattedText text={resolution.body} />
                        </div>
                        {resolution.metatext && (
                            <div className="metatext" style={{ marginTop: '1rem', fontStyle: 'italic', color: 'var(--text-secondary)' }}>
                                <FormattedText text={resolution.metatext} />
                            </div>
                        )}
                    </div>
                </div>

                {changes.length > 0 && 
                    <div className="quality-changes-container">
                        {changes.map((change) => {
                            if (change.hidden && !showHidden) return null;

                            const resolvedChangeText = evaluateText(change.changeText, postResolutionQualities, qualityDefs, null, 0, {}, undefined, undefined, 0, undefined, engine.scopes);
                            const finalChange = {...change, changeText: resolvedChangeText};
                            const catDef = categories[change.category || ""] || categories['default'];

                            const qualityDef = qualityDefs[change.qid];
                            const iconCode = qualityDef?.image || change.qid;
                            const hasIcon = !!(imageLibrary[iconCode] || (iconCode && iconCode.startsWith('http')));

                            return (
                                <div key={change.qid} style={{ opacity: change.hidden ? 0.6 : 1, display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                                    {hasIcon ? (
                                        <div style={{ width: '40px', height: '40px', flexShrink: 0, marginTop: '2px' }}>
                                            <GameImage 
                                                code={iconCode}
                                                imageLibrary={imageLibrary}
                                                type="icon" 
                                                settings={settings}
                                                className="option-image"
                                            />
                                        </div>
                                    ) : (
                                        <div style={{ width: '40px', flexShrink: 0 }}></div>
                                    )}
                                    <div style={{ flex: 1 }}>
                                        <QualityChangeBar 
                                            change={finalChange} 
                                            categoryDef={catDef} 
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                }
                {canDebug && (
                    <div style={{ marginTop: '20px', border: '1px solid #7f8c8d', borderRadius: '4px', overflow: 'hidden' }}>
                         <div 
                            onClick={() => setShowDebug(!showDebug)}
                            style={{ 
                                background: (resolution.errors && resolution.errors.length > 0) ? '#e74c3c' : '#7f8c8d', 
                                color: 'var(--text-primary)', padding: '8px 12px', 
                                cursor: 'pointer', display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' 
                            }}
                        >
                            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                {(resolution.errors && resolution.errors.length > 0)
                                    ? <><WarningIcon width={14} height={14} /> Script Errors Detected</>
                                    : <><WrenchIcon width={14} height={14} /> Debug Console</>}
                            </span>
                            <span>{showDebug ? '▼' : '▶'}</span>
                        </div>
                        {showDebug && (
                            <div style={{ 
                                background: '#2c3e50', color: '#ecf0f1', padding: '12px', fontFamily: 'monospace', 
                                fontSize: '0.85rem', maxHeight: '400px', overflowY: 'auto'
                            }}>
                                <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', marginBottom: '10px' }}>
                                    <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} style={{ marginRight: '8px' }}/>
                                    Show Hidden Effects
                                </label>
                                {resolution.errors && resolution.errors.length > 0 && (
                                    <div style={{ marginBottom: '15px', borderBottom: '1px solid #95a5a6', paddingBottom: '10px' }}>
                                        <strong style={{ color: '#e74c3c' }}>Errors:</strong>
                                        <ul style={{ margin: '5px 0', paddingLeft: '20px' }}>
                                            {resolution.errors.map((err, idx) => <li key={idx} style={{ marginBottom: '4px', whiteSpace: 'pre-wrap' }}>{err}</li>)}
                                        </ul>
                                    </div>
                                )}
                                {resolution.rawEffects && (
                                    <div style={{ marginBottom: '15px' }}><strong style={{ color: '#95a5a6' }}>Raw ScribeScript:</strong><pre style={{ background: '#000', padding: '8px', marginTop: '5px', whiteSpace: 'pre-wrap', borderRadius: '4px', color: '#95a5a6', opacity: 0.8 }}>{resolution.rawEffects}</pre></div>
                                )}
                                {resolution.resolvedEffects && resolution.resolvedEffects.length > 0 && (
                                    <div><strong style={{ color: '#2ecc71' }}>Final Execution Trace:</strong><pre style={{ background: '#000', padding: '8px', marginTop: '5px', whiteSpace: 'pre-wrap', borderRadius: '4px', color: '#f1c40f' }}>{resolution.resolvedEffects.join('\n')}</pre></div>
                                )}
                            </div>
                        )}
                    </div>
                )}

                <button className="option-button continue-button" onClick={handleContinue}>Continue</button>
            </div>
        );
    }
    
    const getLockReason = (condition: string): string => {
        return formatLockReason(condition, {
            getQualityName: qid => qualityDefs[qid]?.name ?? qid,
            qualities,
            evaluate: text => engine.evaluateText(text)
        });
    };

    const safeOptions = storylet.options || [];

    const optionsToDisplay: DisplayOption[] = safeOptions
        .filter(option => evaluateCondition(option.visible_if, qualities, qualityDefs, null, 0, {}, undefined, undefined, 0, engine.scopes))
        .map(option => {
            const isLocked = option.unlock_if ? !engine.evaluateCondition(option.unlock_if) : false;
            
            let lockReason = '';
            
            if (isLocked) {
                // Check for custom lock message first
                if ((option as any).lock_message) {
                    // Evaluate ScribeScript in the custom message
                    lockReason = engine.evaluateText((option as any).lock_message);
                } else if (option.unlock_if) {
                    // Fallback to auto-generated default
                    lockReason = getLockReason(option.unlock_if);
                }
            }

            const { chance, text } = getChallengeDetails(option.challenge, engine.getEffectiveQualitiesProxy(), qualityDefs, engine.scopes);
            const skillCheckText = chance !== null && !isLocked ? `${text} [${chance}%]` : '';
            return { ...option, isLocked, lockReason, skillCheckText, chance };
        });
        
    const imageCode = storylet.image_code || "";
        
    return (
        <div className="storylet-container">
            <div className="storylet-main-content">
                {imageCode && ( 
                    <div className="storylet-image-frame storylet-image-container"> 
                        <GameImage 
                            code={imageCode} 
                            imageLibrary={imageLibrary} 
                            type="storylet"
                            alt={storylet.name}
                            className="storylet-image"
                            evaluateText={evalText}
                        />
                    </div>
                )}
                <div className="storylet-text-content">
                    <h1><FormattedText text={evalText(storylet.name)} /></h1>
                    <div className="storylet-text">
                        <FormattedText text={evalText(storylet.text)} />
                    </div>
                    {storylet.metatext && (
                         <div className="metatext">
                            <FormattedText text={evalText(storylet.metatext)} />
                        </div>
                    )}
                </div>
            </div>

            <div className="options-container">
                {optionsToDisplay.map((option) => {
                    const showCost = settings.useActionEconomy;
                    let costDisplay = null;
                    if (showCost) {
                        const rawCost = option.computed_action_cost;
                        if (typeof rawCost === 'number') {
                            if (rawCost > 0) costDisplay = <span className="cost-badge cost-numeric">{rawCost} Actions</span>;
                            else costDisplay = <span className="cost-badge cost-free">Free</span>;
                        } else if (typeof rawCost === 'string') {
                            const cleanLogic = rawCost.replace(/\$/g, '');
                            costDisplay = <span className="cost-badge cost-logic" title={rawCost}>{cleanLogic}</span>;
                        }
                    }
                    const evaluatedName = evalText(option.name);
                    const description = option.short ? evalText(option.short) : '';
                    const showHeading = !description.trim() || !option.tags?.includes('prose-first');

                    return (
                        <button 
                            key={option.id} 
                            className={`option-button ${option.isLocked ? 'locked' : ''} ${option.tags?.includes('dangerous') ? 'dangerous-border' : ''}`}
                            onClick={() => handleOptionClick(option)}
                            disabled={option.isLocked || isLoading}
                            style={option.tags?.includes('dangerous') ? { borderColor: 'var(--danger-color)' } : {}}
                        >
                            <div className="option-content-wrapper">
                                {option.image_code && (
                                    <div className="option-image-container">
                                        <GameImage 
                                            code={option.image_code} 
                                            imageLibrary={imageLibrary} 
                                            type="icon" 
                                            alt={showHeading ? evaluatedName : ''}
                                            className="option-image"
                                            evaluateText={evalText}
                                        />
                                    </div>
                                )}
                                <div className="option-text-wrapper">
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                                        {showHeading && (
                                            <h3 style={{ margin: 0, padding: 0 }}>
                                                <FormattedText text={evaluatedName} />
                                            </h3>
                                        )}
                                        {costDisplay}
                                    </div>
                                    {description && <div className="option-short-desc"><FormattedText text={description} /></div>}
                                    {option.meta && <div className="option-meta-text"><FormattedText text={evalText(option.meta)} /></div>}
                                    {option.skillCheckText && (
                                        <p className="option-skill-check" style={{ color: option.chance !== null ? (option.chance > 80 ? '#2ecc71' : option.chance < 40 ? '#e74c3c' : '#f1c40f') : 'inherit' }}>
                                            {option.skillCheckText}
                                        </p>
                                    )}
                                    {option.isLocked && <p className="option-locked-reason">{option.lockReason}</p>}
                                </div>
                            </div>
                        </button>
                    );
                })}
            </div>

            <div className="footer-actions">
                {returnTargetId !== null && (
                    <button className="option-button return-button" onClick={() => onFinish(qualities, returnTargetId)}>
                        {returnTargetId && returnTargetName
                            ? `Return to ${evalText(returnTargetName)}`
                            : ('deck' in storylet)
                                ? 'Put Card Back (Return to Hand)'
                                : (eventSource === 'item') 
                                    ? 'Return to Inventory' 
                                    : 'Return to Location'
                        }
                    </button>
                )}
            </div>

            {socialPicker && (
                <div 
                    onClick={() => !candidatesLoading && setSocialPicker(null)}
                    style={{
                        position: 'fixed', inset: 0, zIndex: 1000,
                        background: 'rgba(0,0,0,0.7)', display: 'flex',
                        alignItems: 'center', justifyContent: 'center', padding: '1rem'
                    }}
                >
                    <div 
                        onClick={e => e.stopPropagation()}
                        style={{
                            background: 'var(--bg-panel, #1a1a2e)', border: '1px solid var(--border-color, #444)',
                            borderRadius: 'var(--border-radius, 8px)', padding: '1.5rem', width: '100%', maxWidth: '420px',
                            maxHeight: '70vh', overflowY: 'auto'
                        }}
                    >
                        <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1.1rem' }}>Choose a target</h3>
                        <p style={{ margin: '0 0 1rem 0', fontSize: '0.85rem', color: 'var(--text-muted, #999)' }}>
                            {socialPicker.name}
                        </p>
                        {candidatesLoading && <div style={{ color: 'var(--text-muted, #999)', fontStyle: 'italic' }}>Looking around…</div>}
                        {!candidatesLoading && socialCandidates.length === 0 && (
                            <div style={{ color: 'var(--text-muted, #999)', fontStyle: 'italic' }}>Nobody here to target.</div>
                        )}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                            {socialCandidates.map(c => (
                                <button
                                    key={c.characterId}
                                    className="option-button"
                                    disabled={isLoading}
                                    onClick={() => handleOptionClick(socialPicker, c.characterId)}
                                    style={{ textAlign: 'left', padding: '0.75rem' }}
                                >
                                    {c.name}
                                </button>
                            ))}
                        </div>
                        <button
                            className="option-button return-button"
                            onClick={() => setSocialPicker(null)}
                            style={{ width: '100%', marginTop: '1rem' }}
                            disabled={isLoading}
                        >
                            Never mind
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}