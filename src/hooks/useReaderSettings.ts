import { useState, useEffect, useCallback } from 'react';

const SETTINGS_STORAGE_KEY = 'moneyStuffReaderSettings';

export const MIN_FONT_SIZE = 12;
export const MAX_FONT_SIZE = 28;
export const DEFAULT_FONT_SIZE = 16;

interface ReaderSettings {
    fontSize: number;
}

const clampFontSize = (size: number): number =>
    Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(size)));

export const useReaderSettings = () => {
    const [fontSize, setFontSize] = useState<number>(() => {
        try {
            const storedSettings = localStorage.getItem(SETTINGS_STORAGE_KEY);
            if (storedSettings) {
                const parsedSettings: Partial<ReaderSettings> = JSON.parse(storedSettings);
                if (typeof parsedSettings.fontSize === 'number' && !Number.isNaN(parsedSettings.fontSize)) {
                    return clampFontSize(parsedSettings.fontSize);
                }
            }
        } catch (error) {
            console.error('Failed to parse reader settings from localStorage', error);
        }
        return DEFAULT_FONT_SIZE;
    });

    useEffect(() => {
        try {
            const settingsToStore: ReaderSettings = { fontSize };
            localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settingsToStore));
        } catch (error) {
            console.error('Failed to save reader settings to localStorage', error);
        }
    }, [fontSize]);

    const increaseFontSize = useCallback(() => {
        setFontSize((prevSize) => clampFontSize(prevSize + 1));
    }, []);

    const decreaseFontSize = useCallback(() => {
        setFontSize((prevSize) => clampFontSize(prevSize - 1));
    }, []);

    const resetFontSize = useCallback(() => {
        setFontSize(DEFAULT_FONT_SIZE);
    }, []);

    return {
        fontSize,
        increaseFontSize,
        decreaseFontSize,
        resetFontSize,
        canIncreaseFontSize: fontSize < MAX_FONT_SIZE,
        canDecreaseFontSize: fontSize > MIN_FONT_SIZE,
        isDefaultFontSize: fontSize === DEFAULT_FONT_SIZE,
    };
};
