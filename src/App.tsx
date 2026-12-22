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
    Snackbar,
    Alert,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogContentText,
    DialogActions,
    useMediaQuery
} from '@mui/material';
import Brightness4Icon from '@mui/icons-material/Brightness4';
import Brightness7Icon from '@mui/icons-material/Brightness7';
import EmailIcon from '@mui/icons-material/Email';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import FormatListNumberedIcon from '@mui/icons-material/FormatListNumbered';
import ContentPasteIcon from '@mui/icons-material/ContentPaste';
import { EmailInputPage, EmailReaderPage } from './components';
import { useEmailData } from './hooks/useEmailData';
import { useReaderSettings } from './hooks/useReaderSettings';
import { readEmailFromClipboard, shouldWarnMissingFootnotes } from './utils/clipboard';

interface HeaderNotice {
    message: string;
    severity: 'success' | 'warning' | 'error';
    showGoToInput?: boolean;
}

function App() {
    const [mode, setMode] = useState<PaletteMode>(() => {
        const savedMode = localStorage.getItem('themeMode') || localStorage.getItem('mui-mode');
        return (savedMode === 'dark' || savedMode === 'light') ? savedMode : 'light';
    });
    const [readProgress, setReadProgress] = useState(0);
    const [allFootnotesOpen, setAllFootnotesOpen] = useState(false);
    const [pendingHeaderPaste, setPendingHeaderPaste] = useState<string | null>(null);
    const [headerNotice, setHeaderNotice] = useState<HeaderNotice | null>(null);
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
        setHeaderNotice(null);
        clearEmailData();
    };

    const parseFromHeader = async (content: string) => {
        try {
            pendingScrollRestoreRef.current = 0;
            setAllFootnotesOpen(false);
            const parsed = await parseEmail(content);
            setHeaderNotice({
                severity: 'success',
                message: `Loaded new email (${parsed.footnotes.length} ${parsed.footnotes.length === 1 ? 'footnote' : 'footnotes'})`,
            });
        } catch (err) {
            setHeaderNotice({
                severity: 'error',
                message: err instanceof Error ? err.message : 'Failed to parse pasted email.',
            });
        }
    };

    const handleHeaderPasteAndParse = async () => {
        const { text, error: readError } = await readEmailFromClipboard();

        if (!text) {
            if (readError === 'blocked') {
                setHeaderNotice({
                    severity: 'warning',
                    message: 'Clipboard access was blocked. Paste manually on the input screen.',
                    showGoToInput: true,
                });
            } else {
                setHeaderNotice({
                    severity: 'warning',
                    message: 'Your clipboard looks empty. Copy an email first and try again.',
                });
            }
            return;
        }

        if (shouldWarnMissingFootnotes(text)) {
            setPendingHeaderPaste(text);
            return;
        }

        await parseFromHeader(text);
    };

    const handleContinueHeaderPaste = () => {
        if (pendingHeaderPaste) {
            void parseFromHeader(pendingHeaderPaste);
        }
        setPendingHeaderPaste(null);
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
                                        display: { xs: 'none', md: 'block' },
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
                                    {isMobile ? (
                                        <Tooltip title="Paste & Parse" describeChild>
                                            <span>
                                                <IconButton
                                                    onClick={handleHeaderPasteAndParse}
                                                    disabled={isLoading}
                                                    color="primary"
                                                    aria-label="Paste & Parse"
                                                    size="small"
                                                    sx={{ mr: 0.25 }}
                                                >
                                                    <ContentPasteIcon fontSize="small" />
                                                </IconButton>
                                            </span>
                                        </Tooltip>
                                    ) : (
                                        <Button
                                            onClick={handleHeaderPasteAndParse}
                                            disabled={isLoading}
                                            variant="outlined"
                                            size="small"
                                            startIcon={<ContentPasteIcon fontSize="small" />}
                                            sx={{ mr: 0.75, flexShrink: 0 }}
                                        >
                                            Paste &amp; Parse
                                        </Button>
                                    )}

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

                <Snackbar
                    open={Boolean(headerNotice)}
                    autoHideDuration={headerNotice?.severity === 'success' ? 3000 : 5000}
                    onClose={() => setHeaderNotice(null)}
                    anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
                >
                    {headerNotice ? (
                        <Alert
                            severity={headerNotice.severity}
                            onClose={() => setHeaderNotice(null)}
                            action={
                                headerNotice.showGoToInput ? (
                                    <Button color="inherit" size="small" onClick={handleBackToInput}>
                                        Paste manually
                                    </Button>
                                ) : undefined
                            }
                            sx={{ width: '100%' }}
                        >
                            {headerNotice.message}
                        </Alert>
                    ) : undefined}
                </Snackbar>

                <Dialog
                    open={Boolean(pendingHeaderPaste)}
                    onClose={() => setPendingHeaderPaste(null)}
                    aria-labelledby="header-warning-dialog-title"
                    aria-describedby="header-warning-dialog-description"
                >
                    <DialogTitle id="header-warning-dialog-title">
                        Warning: Missing Footnotes
                    </DialogTitle>
                    <DialogContent>
                        <DialogContentText id="header-warning-dialog-description">
                            It looks like the email in your clipboard contains footnote references (e.g., [1]), but some footnotes are missing.
                            <br /><br />
                            This usually happens if the email was clipped by your email client (e.g., &ldquo;Message clipped&rdquo; / &ldquo;View entire message&rdquo;).
                        </DialogContentText>
                    </DialogContent>
                    <DialogActions sx={{ px: 3, pb: 2 }}>
                        <Button onClick={() => setPendingHeaderPaste(null)} color="inherit">
                            Keep Current Email
                        </Button>
                        <Button onClick={handleContinueHeaderPaste} variant="contained" autoFocus>
                            Continue Anyway
                        </Button>
                    </DialogActions>
                </Dialog>
            </Box>
        </ThemeProvider>
    );
}

export default App;