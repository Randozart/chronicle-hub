'use client';

import { useEffect, useState } from 'react';

export default function PreviewLinkSettings({ storyId }: { storyId: string }) {
    const endpoint = `/api/admin/preview-link?${new URLSearchParams({ storyId })}`;
    const [available, setAvailable] = useState(false);
    const [expiresAt, setExpiresAt] = useState<string | null>(null);
    const [link, setLink] = useState('');
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        fetch(endpoint, { signal: controller.signal, cache: 'no-store' }).then(async response => {
            if (!response.ok) return;
            const data = await response.json();
            if (controller.signal.aborted) return;
            setAvailable(true);
            setExpiresAt(data.expiresAt);
        }).catch(() => {});
        return () => controller.abort();
    }, [endpoint]);

    async function update(method: 'POST' | 'DELETE') {
        setBusy(true);
        setMessage('');
        try {
            const response = await fetch(endpoint, {
                method,
                headers: { 'Content-Type': 'application/json' },
            });
            if (!response.ok) throw new Error('Preview link update failed.');
            if (method === 'POST') {
                const data = await response.json();
                setLink(new URL(data.path, window.location.origin).href);
                setExpiresAt(data.expiresAt);
            } else {
                setLink('');
                setExpiresAt(null);
                setMessage('Preview link revoked.');
            }
        } catch {
            setMessage('Could not update the preview link. Try again.');
        } finally {
            setBusy(false);
        }
    }

    if (!available) return null;
    return (
        <div className="special-field-group">
            <h3 className="special-label">Guest preview link</h3>
            <p className="special-desc">
                Anyone with the link can play without a ChronicleHub account. Links expire after seven days.
                Creating a new link revokes the previous one.
            </p>
            {expiresAt && <p>Expires {new Date(expiresAt).toLocaleString()}</p>}
            {link && <input className="form-input" aria-label="Guest preview URL" value={link}
                readOnly onFocus={event => event.currentTarget.select()} />}
            <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="button" className="save-btn" disabled={busy} onClick={() => update('POST')}>
                    {expiresAt ? 'Replace preview link' : 'Create preview link'}
                </button>
                {link && <button type="button" className="save-btn" onClick={async () => {
                    try {
                        await navigator.clipboard.writeText(link);
                        setMessage('Preview link copied.');
                    } catch {
                        setMessage('Select the preview URL to copy it.');
                    }
                }}>Copy link</button>}
                {expiresAt && <button type="button" className="save-btn" disabled={busy}
                    onClick={() => update('DELETE')}>Revoke link</button>}
            </div>
            {message && <p role="status">{message}</p>}
        </div>
    );
}
