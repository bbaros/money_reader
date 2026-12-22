import { findFootnoteReferences, parseMatthewLevineEmail } from './emailParser';

export interface ClipboardReadResult {
    text: string;
    error: 'blocked' | 'empty' | null;
}

export async function readEmailFromClipboard(): Promise<ClipboardReadResult> {
    let text = '';
    let permissionError = false;

    try {
        if (navigator.clipboard && navigator.clipboard.read) {
            const clipboardItems = await navigator.clipboard.read();
            for (const item of clipboardItems) {
                if (item.types.includes('text/html')) {
                    const blob = await item.getType('text/html');
                    text = await blob.text();
                    break;
                }
                if (item.types.includes('text/plain')) {
                    const blob = await item.getType('text/plain');
                    text = await blob.text();
                    break;
                }
            }
        }

        if (!text && navigator.clipboard && navigator.clipboard.readText) {
            text = await navigator.clipboard.readText();
        }
    } catch (err) {
        console.error('Failed to paste from clipboard:', err);
        permissionError = true;
        if (navigator.clipboard && navigator.clipboard.readText) {
            try {
                text = await navigator.clipboard.readText();
                permissionError = false;
            } catch (readTextErr) {
                console.error('Failed to read clipboard text:', readTextErr);
            }
        }
    }

    if (text && text.trim()) {
        return { text, error: null };
    }

    if (permissionError || !navigator.clipboard) {
        return { text: '', error: 'blocked' };
    }

    return { text: '', error: 'empty' };
}

export function shouldWarnMissingFootnotes(contentToParse: string): boolean {
    try {
        const localParsed = parseMatthewLevineEmail(contentToParse);
        const references = findFootnoteReferences(localParsed.mainContent);
        const footnoteIds = localParsed.footnotes.map(f => f.id);
        const missingDefinitions = references.filter(id => !footnoteIds.includes(id));
        const normalizedText = contentToParse.replace(/<[^>]*>/g, ' ');
        const hasEmailEnding = /Follow\s+Us|You\s+received\s+this\s+message\s+because\s+you\s+are\s+subscribed\s+to\s+Bloomberg/i.test(normalizedText);

        // Do not block emails where footnote extraction found nothing, or whose Bloomberg footer confirms the copy reached the end.
        return (
            footnoteIds.length > 0 &&
            references.length > 0 &&
            missingDefinitions.length > 0 &&
            !hasEmailEnding
        );
    } catch {
        return false;
    }
}
