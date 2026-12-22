import { useState, useMemo, useEffect, useRef } from 'react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import {
    CssBaseline,
    Box,
    IconButton,
    PaletteMode,
    Typography,
    Button,
    Chip,
    Tooltip,
    useMediaQuery
} from '@mui/material';
import Brightness4Icon from '@mui/icons-material/Brightness4';
import Brightness7Icon from '@mui/icons-material/Brightness7';
import EmailIcon from '@mui/icons-material/Email';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import FormatListNumberedIcon from '@mui/icons-material/FormatListNumbered';
import { EmailInputPage, EmailReaderPage } from './components';
import { useEmailData } from './hooks/useEmailData';
import { useReaderSettings } from './hooks/useReaderSettings';

function App() {
    const [mode, setMode] = useState<PaletteMode>(() => {
        const savedMode = localStorage.getItem('themeMode') || localStorage.getItem('mui-mode');
        return (savedMode === 'dark' || savedMode === 'light') ? savedMode : 'light';
    });
    const [readProgress, setReadProgress] = useState(0);
    const [allFootnotesOpen, setAllFootnotesOpen] = useState(false);
    const pendingScrollRestoreRef = useRef<number | null>(null);

    useEffect(() => {
        localStorage.setItem('themeMode', mode);
        document.documentElement.setAttribute('data-mui-color-scheme', mode);
    }, [mode]);

    const colorMode = useMemo(
        () => ({
            toggleColorMode: () => {
                setMode((prevMode: PaletteMode) => (prevMode === 'light' ? 'dark' : 'light'));
            },
        }),
        [],
    );

    const theme = useMemo(() => createTheme({
        palette: {
            mode,
            ...(mode === 'light'
                ? {
                    primary: { main: '#1976d2' },
                    secondary: { main: '#dc004e' },
                    background: { default: '#f5f6f8', paper: '#ffffff' },
                    text: { primary: '#1a1a1a', secondary: '#5f6368' },
                }
                : {
                    primary: { main: '#90caf9' },
                    secondary: { main: '#f48fb1' },
                    background: { default: '#121212', paper: '#1c1c1e' },
                    text: { primary: '#ececec', secondary: '#a8a8b3' },
                }),
        },
        typography: {
            fontFamily: '"Inter", "Roboto", "Helvetica", "Arial", sans-serif',
            h4: { fontWeight: 600 },
            h5: { fontWeight: 600 },
            h6: { fontWeight: 600 },
        },
        components: {
            MuiButton: {
                styleOverrides: {
                    root: {
                        textTransform: 'none',
                        fontWeight: 600,
                    },
                },
            },
        },
    }), [mode]);

    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

    const {
        parsedEmail,
        savedEmail,
        isLoading,
        error,
        activeFootnoteId,
        parseEmail,
        clearEmailData,
        resumeSavedEmail,
        dismissSavedEmail,
        saveScrollPosition,
        getSavedScrollPosition,
        setActiveFootnote
    } = useEmailData();

    const {
        fontSize,
        increaseFontSize,
        decreaseFontSize,
        resetFontSize,
        canIncreaseFontSize,
        canDecreaseFontSize,
        isDefaultFontSize,
    } = useReaderSettings();

    const currentPage = parsedEmail ? 'reader' : 'input';

    // Restore scroll on initial mount if a parsed email was loaded from localStorage.
    useEffect(() => {
        if (parsedEmail) {
            const savedY = getSavedScrollPosition();
            if (savedY > 0) {
                pendingScrollRestoreRef.current = savedY;
            }
        }
        // Only run on mount
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Reset or restore document scroll position when switching pages.
    useEffect(() => {
        if (currentPage === 'reader') {
            const targetY = pendingScrollRestoreRef.current ?? 0;
            pendingScrollRestoreRef.current = null;
            requestAnimationFrame(() => {
                window.scrollTo({ top: targetY, behavior: 'auto' });
            });
        } else {
            setReadProgress(0);
            setAllFootnotesOpen(false);
            window.scrollTo({ top: 0, behavior: 'auto' });
        }
    }, [currentPage, parsedEmail]);

    // Track reading progress and persist scroll position while reading.
    useEffect(() => {
        if (currentPage !== 'reader') return;

        let saveTimer: number | null = null;
        const handleScroll = () => {
            const scrollTop = window.scrollY;
            const docHeight = document.documentElement.scrollHeight - window.innerHeight;
            const progress = docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0;
            setReadProgress(progress);

            if (saveTimer !== null) {
                window.clearTimeout(saveTimer);
            }
            saveTimer = window.setTimeout(() => {
                saveScrollPosition(scrollTop);
            }, 250);
        };

        handleScroll();
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => {
            window.removeEventListener('scroll', handleScroll);
            if (saveTimer !== null) {
                window.clearTimeout(saveTimer);
            }
        };
    }, [currentPage, saveScrollPosition]);

    const handleEmailParsed = () => {
        pendingScrollRestoreRef.current = 0;
    };

    const handleResumeSavedEmail = () => {
        pendingScrollRestoreRef.current = getSavedScrollPosition();
        resumeSavedEmail();
    };

    const handleBackToInput = () => {
        saveScrollPosition(window.scrollY);
        clearEmailData();
    };

    const handleFootnoteClick = (footnoteId: number | null) => {
        setActiveFootnote(footnoteId);
    };

    const footnoteCount = parsedEmail?.footnotes.length ?? 0;
    const themeToggleLabel = mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';

    return (
        <ThemeProvider theme={theme}>
            <CssBaseline />
            <Box
                sx={{
                    minHeight: '100vh',
                    backgroundColor: 'background.default',
                    color: 'text.primary',
                    display: 'flex',
                    flexDirection: 'column',
                }}
            >
                {/* Sticky Responsive App Header */}
                <Box
                    component="header"
                    sx={{
                        position: 'sticky',
                        top: 0,
                        zIndex: (t) => t.zIndex.appBar,
                        backgroundColor: 'background.paper',
                        borderBottom: `1px solid ${theme.palette.divider}`,
                        width: '100%',
                    }}
                >
                    <Box
                        sx={{
                            maxWidth: '960px',
                            mx: 'auto',
                            px: { xs: 1, sm: 2 },
                            minHeight: { xs: 52, sm: 60 },
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 1,
                        }}
                    >
                        {currentPage === 'input' ? (
                            <Box sx={{ display: 'flex', alignItems: 'center', minWidth: 0, gap: 1 }}>
                                <EmailIcon sx={{ fontSize: { xs: 24, sm: 28 }, color: 'primary.main', flexShrink: 0 }} />
                                <Typography
                                    variant="h6"
                                    component="h1"
                                    noWrap
                                    sx={{
                                        color: 'primary.main',
                                        fontWeight: 700,
                                        fontSize: { xs: '1.05rem', sm: '1.35rem' },
                                    }}
                                >
                                    Money Stuff Reader
                                </Typography>
                            </Box>
                        ) : (
                            <Box sx={{ display: 'flex', alignItems: 'center', minWidth: 0, gap: { xs: 0.5, sm: 1.5 } }}>
                                {isMobile ? (
                                    <IconButton
                                        onClick={handleBackToInput}
                                        color="inherit"
                                        aria-label="Back"
                                        edge="start"
                                        size="medium"
                                    >
                                        <ArrowBackIcon />
                                    </IconButton>
                                ) : (
                                    <Button
                                        startIcon={<ArrowBackIcon />}
                                        onClick={handleBackToInput}
                                        variant="outlined"
                                        size="small"
                                        sx={{ flexShrink: 0 }}
                                    >
                                        Back
                                    </Button>
                                )}

                                <Typography
                                    variant="h6"
                                    component="h1"
                                    noWrap
                                    sx={{
                                        color: 'primary.main',
                                        fontWeight: 700,
                                        fontSize: '1.1rem',
                                        display: { xs: 'none', sm: 'block' },
                                    }}
                                >
                                    Money Stuff Reader
                                </Typography>

                                <Chip
                                    icon={<FormatListNumberedIcon sx={{ fontSize: 16 }} />}
                                    label={`${footnoteCount} ${footnoteCount === 1 ? 'footnote' : 'footnotes'}`}
                                    size="small"
                                    variant="outlined"
                                    color="primary"
                                    onClick={footnoteCount > 0 ? () => setAllFootnotesOpen(true) : undefined}
                                    sx={{
                                        fontWeight: 500,
                                        flexShrink: 0,
                                        cursor: footnoteCount > 0 ? 'pointer' : 'default',
                                    }}
                                />
                            </Box>
                        )}

                        <Box sx={{ display: 'flex', alignItems: 'center', flexShrink: 0, gap: { xs: 0, sm: 0.25 } }}>
                            {currentPage === 'reader' && (
                                <>
                                    <Tooltip title="Decrease font size" describeChild>
                                        <span>
                                            <IconButton
                                                onClick={decreaseFontSize}
                                                disabled={!canDecreaseFontSize}
                                                color="inherit"
                                                aria-label="decrease font size"
                                                size={isMobile ? 'small' : 'medium'}
                                            >
                                                <ZoomOutIcon fontSize={isMobile ? 'small' : 'medium'} />
                                            </IconButton>
                                        </span>
                                    </Tooltip>

                                    <Tooltip title={isDefaultFontSize ? `Font size (${fontSize}px)` : 'Reset font size'} describeChild>
                                        <span>
                                            <Button
                                                onClick={resetFontSize}
                                                disabled={isDefaultFontSize}
                                                size="small"
                                                color="inherit"
                                                aria-label={`Font size ${fontSize}px, reset to default`}
                                                sx={{
                                                    display: { xs: 'none', sm: 'inline-flex' },
                                                    minWidth: 44,
                                                    px: 0.75,
                                                    fontSize: '0.78rem',
                                                    color: 'text.secondary',
                                                    '&.Mui-disabled': { color: 'text.secondary', opacity: 0.75 },
                                                }}
                                            >
                                                {fontSize}px
                                            </Button>
                                        </span>
                                    </Tooltip>

                                    <Tooltip title="Increase font size" describeChild>
                                        <span>
                                            <IconButton
                                                onClick={increaseFontSize}
                                                disabled={!canIncreaseFontSize}
                                                color="inherit"
                                                aria-label="increase font size"
                                                size={isMobile ? 'small' : 'medium'}
                                            >
                                                <ZoomInIcon fontSize={isMobile ? 'small' : 'medium'} />
                                            </IconButton>
                                        </span>
                                    </Tooltip>
                                </>
                            )}

                            <Tooltip title={themeToggleLabel} describeChild>
                                <IconButton
                                    onClick={colorMode.toggleColorMode}
                                    color="inherit"
                                    aria-label={themeToggleLabel}
                                    size={isMobile ? 'small' : 'medium'}
                                    sx={{ ml: { xs: 0.25, sm: 0.5 } }}
                                >
                                    {theme.palette.mode === 'dark' ? (
                                        <Brightness7Icon fontSize={isMobile ? 'small' : 'medium'} />
                                    ) : (
                                        <Brightness4Icon fontSize={isMobile ? 'small' : 'medium'} />
                                    )}
                                </IconButton>
                            </Tooltip>
                        </Box>
                    </Box>

                    {/* Reading Progress Bar */}
                    {currentPage === 'reader' && (
                        <Box
                            aria-hidden="true"
                            sx={{
                                height: 2,
                                width: '100%',
                                backgroundColor: 'transparent',
                            }}
                        >
                            <Box
                                sx={{
                                    height: '100%',
                                    width: `${readProgress}%`,
                                    backgroundColor: 'primary.main',
                                    transition: 'width 0.1s linear',
                                }}
                            />
                        </Box>
                    )}
                </Box>

                {/* Main Content Area */}
                <Box
                    component="main"
                    sx={{
                        flexGrow: 1,
                        width: '100%',
                        maxWidth: '960px',
                        mx: 'auto',
                        px: currentPage === 'reader' ? { xs: 0, sm: 2 } : { xs: 1.5, sm: 2 },
                        py: currentPage === 'reader' ? { xs: 0, sm: 2.5 } : { xs: 2, sm: 3 },
                    }}
                >
                    {currentPage === 'input' ? (
                        <EmailInputPage
                            onEmailParsed={handleEmailParsed}
                            isLoading={isLoading}
                            error={error}
                            onParseEmail={parseEmail}
                            savedEmail={savedEmail}
                            onResumeSavedEmail={handleResumeSavedEmail}
                            onDismissSavedEmail={dismissSavedEmail}
                        />
                    ) : (
                        parsedEmail && (
                            <EmailReaderPage
                                parsedEmail={parsedEmail}
                                activeFootnoteId={activeFootnoteId}
                                onFootnoteClick={handleFootnoteClick}
                                fontSize={fontSize}
                                allFootnotesOpen={allFootnotesOpen}
                                onCloseAllFootnotes={() => setAllFootnotesOpen(false)}
                            />
                        )
                    )}
                </Box>
            </Box>
        </ThemeProvider>
    );
}

export default App;