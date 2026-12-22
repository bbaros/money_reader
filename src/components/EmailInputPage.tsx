import React, { useState, useRef } from 'react';
import {
    Paper,
    Typography,
    TextField,
    Button,
    Box,
    Alert,
    LinearProgress,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogContentText,
    DialogActions,
    Divider,
    Link,
    useTheme,
    useMediaQuery
} from '@mui/material';
import {
    ArrowForward,
    ContentPaste,
    Clear,
    History
} from '@mui/icons-material';
import { ParsedEmail } from '../utils/types';
import { findFootnoteReferences, parseMatthewLevineEmail } from '../utils/emailParser';

interface EmailInputPageProps {
    onEmailParsed: (parsedEmail: ParsedEmail) => void;
    isLoading: boolean;
    error: string | null;
    onParseEmail: (htmlContent: string) => Promise<ParsedEmail>;
    savedEmail?: ParsedEmail | null;
    onResumeSavedEmail?: () => void;
    onDismissSavedEmail?: () => void;
}

const EmailInputPage: React.FC<EmailInputPageProps> = ({
    onEmailParsed,
    isLoading,
    error,
    onParseEmail,
    savedEmail,
    onResumeSavedEmail,
    onDismissSavedEmail
}) => {
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);

    const [emailContent, setEmailContent] = useState('');
    const [clipboardError, setClipboardError] = useState<string | null>(null);
    const [showWarning, setShowWarning] = useState(false);
    const [pendingContent, setPendingContent] = useState<string | null>(null);

    const callOnParseEmailSafe = async (content: string) => {
        try {
            const parsedEmail = await onParseEmail(content);
            onEmailParsed(parsedEmail);
        } catch {
            // Error is handled by the hook
        }
    };

    const handleParseEmail = async (contentOverride?: string) => {
        const contentToParse = typeof contentOverride === 'string' ? contentOverride : emailContent;

        if (!contentToParse.trim()) {
            return;
        }

        try {
            const localParsed = parseMatthewLevineEmail(contentToParse);

            const references = findFootnoteReferences(localParsed.mainContent);
            const footnoteIds = localParsed.footnotes.map(f => f.id);
            const missingDefinitions = references.filter(id => !footnoteIds.includes(id));
            const normalizedText = contentToParse.replace(/<[^>]*>/g, ' ');
            const hasEmailEnding = /Follow\s+Us|You\s+received\s+this\s+message\s+because\s+you\s+are\s+subscribed\s+to\s+Bloomberg/i.test(normalizedText);

            // Do not block emails where footnote extraction found nothing, or whose Bloomberg footer confirms the copy reached the end.
            if (
                footnoteIds.length > 0 &&
                references.length > 0 &&
                missingDefinitions.length > 0 &&
                !hasEmailEnding
            ) {
                setPendingContent(contentToParse);
                setShowWarning(true);
                return;
            }
        } catch {
            // If local parse fails (e.g. invalid format), let the main handler try and set the error state
        }

        await callOnParseEmailSafe(contentToParse);
    };

    const handleContinueParsing = () => {
        if (pendingContent) {
            callOnParseEmailSafe(pendingContent);
        }
        handleCloseWarning();
    };

    const handleCloseWarning = () => {
        setShowWarning(false);
        setPendingContent(null);
    };

    const handleBackFromWarning = () => {
        setEmailContent('');
        handleCloseWarning();
    };

    const handlePasteAndParse = async () => {
        setClipboardError(null);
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
            setEmailContent(text);
            handleParseEmail(text);
            return;
        }

        if (permissionError || !navigator.clipboard) {
            setClipboardError('Clipboard access was blocked by your browser. Tap the box below and paste manually.');
        } else {
            setClipboardError('Your clipboard looks empty. Copy the email from your mail app first, or paste directly below.');
        }
        textareaRef.current?.focus();
    };

    const handleKeyDown = (event: React.KeyboardEvent) => {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
            handleParseEmail();
        }
    };

    const hasContent = emailContent.trim().length > 0;

    return (
        <Box sx={{ maxWidth: 760, mx: 'auto' }}>
            {savedEmail && onResumeSavedEmail && (
                <Alert
                    severity="info"
                    icon={<History fontSize="inherit" />}
                    onClose={onDismissSavedEmail}
                    action={
                        <Button color="inherit" size="small" variant="outlined" onClick={onResumeSavedEmail}>
                            Resume
                        </Button>
                    }
                    sx={{ mb: 2, alignItems: 'center' }}
                >
                    Resume previous email ({savedEmail.footnotes.length}{' '}
                    {savedEmail.footnotes.length === 1 ? 'footnote' : 'footnotes'})
                </Alert>
            )}

            <Paper
                elevation={isMobile ? 1 : 3}
                sx={{
                    p: { xs: 2, sm: 3.5 },
                    borderRadius: 2,
                }}
            >
                <Typography variant="body1" color="text.secondary" sx={{ mb: 2.5 }}>
                    Paste a Matt Levine &ldquo;Money Stuff&rdquo; email to read it comfortably with tap-to-view footnotes.
                </Typography>

                {/* Primary 1-tap action above the fold, especially helpful on mobile */}
                <Button
                    fullWidth={isMobile}
                    variant={hasContent ? 'outlined' : 'contained'}
                    size="large"
                    startIcon={<ContentPaste />}
                    onClick={handlePasteAndParse}
                    disabled={isLoading}
                    sx={{ py: 1.25, mb: 2 }}
                >
                    Paste &amp; Parse
                </Button>

                {clipboardError && (
                    <Alert
                        severity="warning"
                        onClose={() => setClipboardError(null)}
                        sx={{ mb: 2 }}
                    >
                        {clipboardError}
                    </Alert>
                )}

                {error && (
                    <Alert severity="error" sx={{ mb: 2 }}>
                        {error}
                    </Alert>
                )}

                <Divider sx={{ mb: 2 }}>
                    <Typography variant="caption" color="text.secondary">
                        or paste manually below
                    </Typography>
                </Divider>

                <TextField
                    fullWidth
                    multiline
                    rows={isMobile ? 5 : 9}
                    inputRef={textareaRef}
                    placeholder="Paste your Matt Levine Money Stuff email here..."
                    value={emailContent}
                    onChange={(e) => {
                        setEmailContent(e.target.value);
                        if (clipboardError) setClipboardError(null);
                    }}
                    onPaste={(e) => {
                        e.preventDefault();
                        const paste = e.clipboardData.getData('text/html') || e.clipboardData.getData('text/plain');
                        setEmailContent(paste);
                        setClipboardError(null);
                    }}
                    onKeyDown={handleKeyDown}
                    disabled={isLoading}
                    sx={{ mb: 2 }}
                />

                {isLoading && <LinearProgress sx={{ mb: 2 }} />}

                <Box
                    sx={{
                        display: 'flex',
                        flexDirection: { xs: 'column', sm: 'row' },
                        justifyContent: 'space-between',
                        alignItems: { xs: 'stretch', sm: 'center' },
                        gap: 1.5,
                    }}
                >
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                        <Typography variant="body2" color="text.secondary">
                            {emailContent.length.toLocaleString()} characters
                        </Typography>
                        {hasContent && (
                            <Button
                                size="small"
                                color="inherit"
                                startIcon={<Clear fontSize="small" />}
                                onClick={() => setEmailContent('')}
                                disabled={isLoading}
                            >
                                Clear
                            </Button>
                        )}
                    </Box>

                    <Button
                        fullWidth={isMobile}
                        variant="contained"
                        size="large"
                        onClick={() => handleParseEmail()}
                        disabled={!hasContent || isLoading}
                        endIcon={<ArrowForward />}
                    >
                        {isLoading ? 'Parsing...' : 'Parse Email'}
                    </Button>
                </Box>

                <Box
                    sx={{
                        mt: 3,
                        pt: 2,
                        borderTop: `1px solid ${theme.palette.divider}`,
                    }}
                >
                    <Typography variant="subtitle2" gutterBottom>
                        How it works
                    </Typography>
                    <Box
                        component="ol"
                        sx={{
                            m: 0,
                            pl: 2.25,
                            color: 'text.secondary',
                            fontSize: '0.875rem',
                            lineHeight: 1.6,
                            '& li': { mb: 0.5 },
                        }}
                    >
                        <li>Copy the full email from your mail app (make sure it isn&apos;t clipped at the bottom).</li>
                        <li>Tap <strong>Paste &amp; Parse</strong> above, or paste directly into the text box.</li>
                        <li>Tap any numbered bracket like <strong>[1]</strong> while reading to view its footnote inline.</li>
                    </Box>
                </Box>
            </Paper>

            <Box sx={{ mt: 2.5, textAlign: 'center' }}>
                <Typography variant="caption" color="text.secondary">
                    Built by{' '}
                    <Link
                        href="https://bojanbaros.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        underline="hover"
                        fontWeight={500}
                    >
                        Bojan Baros
                    </Link>
                </Typography>
            </Box>

            <Dialog
                open={showWarning}
                onClose={handleCloseWarning}
                aria-labelledby="alert-dialog-title"
                aria-describedby="alert-dialog-description"
            >
                <DialogTitle id="alert-dialog-title">
                    Warning: Missing Footnotes
                </DialogTitle>
                <DialogContent>
                    <DialogContentText id="alert-dialog-description">
                        It looks like the text you pasted contains footnote references (e.g., [1]), but some footnotes are missing.
                        <br /><br />
                        This usually happens if the email was clipped by your email client (e.g., &ldquo;Message clipped&rdquo; / &ldquo;View entire message&rdquo;).
                        <br /><br />
                        You can continue with the partial content, or go back to copy the full email.
                    </DialogContentText>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button onClick={handleBackFromWarning} color="inherit">
                        Back
                    </Button>
                    <Button onClick={handleContinueParsing} variant="contained" autoFocus>
                        Continue Anyway
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default EmailInputPage;
