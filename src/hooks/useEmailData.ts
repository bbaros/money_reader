import { useState, useCallback, useEffect } from 'react';
import { EmailParserState, ParsedEmail } from '../utils/types';
import { parseMatthewLevineEmail, EmailParseError } from '../utils/emailParser';

const LOCAL_STORAGE_KEY = 'moneyStuffReaderState';
const SCROLL_STORAGE_KEY = 'moneyStuffReaderScrollY';

interface StoredState {
    rawHtml: string;
    parsedEmail: ParsedEmail | null;
    view?: 'input' | 'reader';
}

interface InternalEmailState extends EmailParserState {
    savedEmail: ParsedEmail | null;
}

export const useEmailData = () => {
    const [state, setState] = useState<InternalEmailState>(() => {
        try {
            const storedItem = localStorage.getItem(LOCAL_STORAGE_KEY);
            if (storedItem) {
                const storedState: StoredState = JSON.parse(storedItem);
                const shouldShowReader = storedState.parsedEmail && storedState.view !== 'input';
                return {
                    rawHtml: storedState.rawHtml || '',
                    parsedEmail: shouldShowReader ? storedState.parsedEmail : null,
                    savedEmail: storedState.parsedEmail || null,
                    isLoading: false,
                    error: null,
                };
            }
        } catch (error) {
            console.error('Failed to parse state from localStorage', error);
        }
        return {
            rawHtml: '',
            parsedEmail: null,
            savedEmail: null,
            isLoading: false,
            error: null,
        };
    });

    const [activeFootnoteId, setActiveFootnoteId] = useState<number | null>(null);

    useEffect(() => {
        try {
            const stateToStore: StoredState = {
                rawHtml: state.rawHtml,
                parsedEmail: state.parsedEmail || state.savedEmail,
                view: state.parsedEmail ? 'reader' : 'input',
            };
            localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(stateToStore));
        } catch (error) {
            console.error('Failed to save state to localStorage', error);
        }
    }, [state.rawHtml, state.parsedEmail, state.savedEmail]);

    const parseEmail = useCallback(async (htmlContent: string) => {
        setState(prev => ({
            ...prev,
            isLoading: true,
            error: null,
        }));

        try {
            const parsedEmail = parseMatthewLevineEmail(htmlContent);

            try {
                localStorage.setItem(SCROLL_STORAGE_KEY, '0');
            } catch {
                // Ignore storage errors
            }

            setState({
                rawHtml: htmlContent,
                parsedEmail,
                savedEmail: parsedEmail,
                isLoading: false,
                error: null,
            });
            setActiveFootnoteId(null);

            return parsedEmail;
        } catch (error) {
            const errorMessage = error instanceof EmailParseError
                ? error.message
                : 'An unexpected error occurred while parsing the email';

            setState(prev => ({
                ...prev,
                isLoading: false,
                error: errorMessage,
            }));

            throw error;
        }
    }, []);

    // Return to input view while keeping the last parsed email resumable
    // so an accidental Back tap on mobile does not permanently lose the article.
    const clearEmailData = useCallback(() => {
        setState(prev => ({
            ...prev,
            parsedEmail: null,
            savedEmail: prev.parsedEmail || prev.savedEmail,
            isLoading: false,
            error: null,
        }));
        setActiveFootnoteId(null);
    }, []);

    const resumeSavedEmail = useCallback(() => {
        setState(prev => {
            if (!prev.savedEmail) return prev;
            return {
                ...prev,
                parsedEmail: prev.savedEmail,
                error: null,
            };
        });
    }, []);

    const dismissSavedEmail = useCallback(() => {
        try {
            localStorage.removeItem(SCROLL_STORAGE_KEY);
        } catch {
            // Ignore storage errors
        }
        setState(prev => ({
            ...prev,
            rawHtml: '',
            parsedEmail: null,
            savedEmail: null,
        }));
    }, []);

    const saveScrollPosition = useCallback((scrollY: number) => {
        try {
            localStorage.setItem(SCROLL_STORAGE_KEY, String(Math.max(0, Math.round(scrollY))));
        } catch {
            // Ignore storage errors
        }
    }, []);

    const getSavedScrollPosition = useCallback((): number => {
        try {
            const raw = localStorage.getItem(SCROLL_STORAGE_KEY);
            const parsed = raw ? parseInt(raw, 10) : 0;
            return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
        } catch {
            return 0;
        }
    }, []);

    const setActiveFootnote = useCallback((footnoteId: number | null) => {
        setActiveFootnoteId(footnoteId);
    }, []);

    return {
        rawHtml: state.rawHtml,
        parsedEmail: state.parsedEmail,
        savedEmail: state.savedEmail,
        isLoading: state.isLoading,
        error: state.error,
        activeFootnoteId,
        parseEmail,
        clearEmailData,
        resumeSavedEmail,
        dismissSavedEmail,
        saveScrollPosition,
        getSavedScrollPosition,
        setActiveFootnote,
    };
};