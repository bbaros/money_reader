import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import {
    Box,
    Typography,
    Paper,
    Popover,
    Drawer,
    IconButton,
    Divider,
    Button,
    useTheme,
    useMediaQuery
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import { ParsedEmail, Footnote } from '../utils/types';

interface EmailMainContentProps {
    parsedEmail: ParsedEmail;
    onFootnoteClick: (footnoteId: number | null) => void;
    activeFootnoteId: number | null;
    fontSize: number;
    allFootnotesOpen: boolean;
    onCloseAllFootnotes: () => void;
}

function decorateHtmlFootnoteRefs(html: string, footnoteIds: Set<number>): string {
    if (typeof document === 'undefined') {
        return html;
    }

    const container = document.createElement('div');
    container.innerHTML = html;

    // Ensure existing .footnote-link anchors are accessible and not double-wrapped.
    container.querySelectorAll('a.footnote-link').forEach((anchor) => {
        anchor.setAttribute('role', 'button');
        if (!anchor.getAttribute('tabindex')) {
            anchor.setAttribute('tabindex', '0');
        }
        anchor.removeAttribute('target');
    });

    // Replace bare [N] references in text nodes that are not already inside footnote links/refs.
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
        textNodes.push(current as Text);
        current = walker.nextNode();
    }

    const refRegex = /\[(\d+)\]/g;
    for (const textNode of textNodes) {
        const parent = textNode.parentElement;
        if (!parent) continue;
        if (parent.closest('.footnote-link, .footnote-ref, script, style')) continue;

        const text = textNode.nodeValue || '';
        refRegex.lastIndex = 0;
        if (!refRegex.test(text)) continue;

        refRegex.lastIndex = 0;
        const fragment = document.createDocumentFragment();
        let lastIndex = 0;
        let match: RegExpExecArray | null;
        let replacedAny = false;

        while ((match = refRegex.exec(text)) !== null) {
            const id = parseInt(match[1], 10);
            // Only turn into a clickable footnote if defined or in normal footnote range (avoids years like [2026]).
            if (!footnoteIds.has(id) && (id < 1 || id > 99)) {
                continue;
            }

            if (match.index > lastIndex) {
                fragment.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
            }

            const span = document.createElement('span');
            span.className = 'footnote-ref';
            span.dataset.footnoteId = String(id);
            span.setAttribute('role', 'button');
            span.setAttribute('tabindex', '0');
            span.setAttribute('aria-label', `View footnote ${id}`);
            span.textContent = match[0];
            fragment.appendChild(span);

            lastIndex = match.index + match[0].length;
            replacedAny = true;
        }

        if (replacedAny) {
            if (lastIndex < text.length) {
                fragment.appendChild(document.createTextNode(text.slice(lastIndex)));
            }
            textNode.parentNode?.replaceChild(fragment, textNode);
        }
    }

    return container.innerHTML;
}

const EmailMainContent: React.FC<EmailMainContentProps> = ({
    parsedEmail,
    onFootnoteClick,
    activeFootnoteId,
    fontSize,
    allFootnotesOpen,
    onCloseAllFootnotes,
}) => {
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
    const isDark = theme.palette.mode === 'dark';

    const contentContainerRef = useRef<HTMLDivElement | null>(null);
    const [popoverAnchorEl, setPopoverAnchorEl] = useState<HTMLElement | null>(null);

    const isHtml = useMemo(
        () => /<[a-z][\s\S]*>/i.test(parsedEmail.mainContent),
        [parsedEmail.mainContent]
    );

    const footnoteIdSet = useMemo(
        () => new Set(parsedEmail.footnotes.map((fn) => fn.id)),
        [parsedEmail.footnotes]
    );

    const currentFootnoteIndex = useMemo(() => {
        if (activeFootnoteId === null) return -1;
        return parsedEmail.footnotes.findIndex((fn) => fn.id === activeFootnoteId);
    }, [activeFootnoteId, parsedEmail.footnotes]);

    const currentFootnote: Footnote | undefined =
        currentFootnoteIndex >= 0 ? parsedEmail.footnotes[currentFootnoteIndex] : undefined;

    // IMPORTANT: Keep processedContent independent of activeFootnoteId so clicking a footnote
    // never remounts dangerouslySetInnerHTML or detaches the Popover anchor element.
    const processedContent = useMemo(() => {
        if (!isHtml) return parsedEmail.mainContent;
        return decorateHtmlFootnoteRefs(parsedEmail.mainContent, footnoteIdSet);
    }, [parsedEmail.mainContent, isHtml, footnoteIdSet]);

    // Update active highlight classes directly on existing DOM nodes without remounting HTML.
    useEffect(() => {
        const container = contentContainerRef.current;
        if (!container || !isHtml) return;

        container.querySelectorAll<HTMLElement>('.footnote-ref, .footnote-link').forEach((el) => {
            const id = parseInt(el.dataset.footnoteId || '0', 10);
            el.classList.toggle('active', activeFootnoteId !== null && id === activeFootnoteId);
        });
    }, [activeFootnoteId, isHtml, processedContent]);

    const handleOpenFootnote = useCallback((footnoteId: number, targetEl: HTMLElement) => {
        if (activeFootnoteId === footnoteId) {
            setPopoverAnchorEl(null);
            onFootnoteClick(null);
            return;
        }
        setPopoverAnchorEl(targetEl);
        onFootnoteClick(footnoteId);
    }, [activeFootnoteId, onFootnoteClick]);

    const handleCloseFootnote = useCallback(() => {
        setPopoverAnchorEl(null);
        if (activeFootnoteId !== null) {
            onFootnoteClick(null);
        }
    }, [activeFootnoteId, onFootnoteClick]);

    const handleStepFootnote = (delta: -1 | 1) => {
        if (currentFootnoteIndex < 0) return;
        const nextIndex = currentFootnoteIndex + delta;
        if (nextIndex < 0 || nextIndex >= parsedEmail.footnotes.length) return;
        const nextFootnote = parsedEmail.footnotes[nextIndex];
        onFootnoteClick(nextFootnote.id);

        if (!isMobile && contentContainerRef.current) {
            const nextEl = contentContainerRef.current.querySelector<HTMLElement>(
                `.footnote-ref[data-footnote-id="${nextFootnote.id}"], .footnote-link[data-footnote-id="${nextFootnote.id}"]`
            );
            if (nextEl) {
                nextEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                setPopoverAnchorEl(nextEl);
            }
        }
    };

    const handleJumpToFootnote = (footnoteId: number) => {
        onCloseAllFootnotes();
        const container = contentContainerRef.current;
        if (!container) return;

        const targetEl = container.querySelector<HTMLElement>(
            `.footnote-ref[data-footnote-id="${footnoteId}"], .footnote-link[data-footnote-id="${footnoteId}"]`
        );
        if (targetEl) {
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            setPopoverAnchorEl(targetEl);
            onFootnoteClick(footnoteId);
        }
    };

    const handleContentClick = (event: React.MouseEvent<HTMLDivElement>) => {
        const target = event.target as HTMLElement | null;
        const footnoteEl = target?.closest<HTMLElement>('.footnote-ref, .footnote-link');
        if (!footnoteEl) return;

        event.preventDefault();
        const footnoteId = parseInt(footnoteEl.dataset.footnoteId || '0', 10);
        if (footnoteId) {
            handleOpenFootnote(footnoteId, footnoteEl);
        }
    };

    const handleContentKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        const target = event.target as HTMLElement | null;
        const footnoteEl = target?.closest<HTMLElement>('.footnote-ref, .footnote-link');
        if (!footnoteEl) return;

        event.preventDefault();
        const footnoteId = parseInt(footnoteEl.dataset.footnoteId || '0', 10);
        if (footnoteId) {
            handleOpenFootnote(footnoteId, footnoteEl);
        }
    };

    const renderPlainTextWithFootnotes = (content: string) => {
        const parts = content.split(/(\[\d+\])/g);

        return parts.map((part, index) => {
            const footnoteMatch = part.match(/^\[(\d+)\]$/);
            if (footnoteMatch) {
                const footnoteId = parseInt(footnoteMatch[1], 10);
                if (footnoteIdSet.has(footnoteId) || (footnoteId >= 1 && footnoteId <= 99)) {
                    const isActive = footnoteId === activeFootnoteId;
                    return (
                        <Box
                            key={index}
                            component="span"
                            role="button"
                            tabIndex={0}
                            className={`footnote-ref ${isActive ? 'active' : ''}`}
                            data-footnote-id={footnoteId}
                            aria-label={`View footnote ${footnoteId}`}
                            onClick={(event) => handleOpenFootnote(footnoteId, event.currentTarget)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    handleOpenFootnote(footnoteId, event.currentTarget);
                                }
                            }}
                        >
                            {part}
                        </Box>
                    );
                }
            }

            return <span key={index}>{part}</span>;
        });
    };

    const footnoteFontSize = Math.max(13, fontSize - 1);
    const hasPrevFootnote = currentFootnoteIndex > 0;
    const hasNextFootnote =
        currentFootnoteIndex >= 0 && currentFootnoteIndex < parsedEmail.footnotes.length - 1;

    const footnoteBodyStyles = {
        fontSize: `${footnoteFontSize}px`,
        lineHeight: 1.65,
        color: 'text.primary',
        wordBreak: 'break-word' as const,
        overflowWrap: 'anywhere' as const,
        '& p': { mt: 0, mb: 1.5, '&:last-child': { mb: 0 } },
        '& a': {
            color: 'primary.main',
            textDecoration: 'underline',
            textUnderlineOffset: '2px',
        },
        '& ul, & ol': { pl: 2.5, my: 1 },
        '& blockquote': {
            mx: 1,
            pl: 1.5,
            borderLeft: `3px solid ${theme.palette.divider}`,
            color: 'text.secondary',
        },
    };

    const renderFootnoteContent = (fn: Footnote) => {
        if (fn.htmlContent) {
            return (
                <Box
                    dangerouslySetInnerHTML={{ __html: fn.htmlContent }}
                    sx={footnoteBodyStyles}
                />
            );
        }
        return (
            <Typography
                component="div"
                sx={{
                    ...footnoteBodyStyles,
                    whiteSpace: 'pre-line',
                }}
            >
                {fn.content}
            </Typography>
        );
    };

    const renderFootnoteHeader = () => (
        <Box
            sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                px: 2,
                py: 1.25,
                borderBottom: `1px solid ${theme.palette.divider}`,
                gap: 1,
                flexShrink: 0,
            }}
        >
            <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, minWidth: 0 }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'primary.main' }}>
                    Footnote [{activeFootnoteId}]
                </Typography>
                {currentFootnoteIndex >= 0 && parsedEmail.footnotes.length > 1 && (
                    <Typography variant="caption" color="text.secondary">
                        {currentFootnoteIndex + 1} of {parsedEmail.footnotes.length}
                    </Typography>
                )}
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, flexShrink: 0 }}>
                {parsedEmail.footnotes.length > 1 && currentFootnoteIndex >= 0 && (
                    <>
                        <IconButton
                            size="small"
                            onClick={() => handleStepFootnote(-1)}
                            disabled={!hasPrevFootnote}
                            aria-label="Previous footnote"
                        >
                            <ChevronLeftIcon fontSize="small" />
                        </IconButton>
                        <IconButton
                            size="small"
                            onClick={() => handleStepFootnote(1)}
                            disabled={!hasNextFootnote}
                            aria-label="Next footnote"
                        >
                            <ChevronRightIcon fontSize="small" />
                        </IconButton>
                    </>
                )}
                <IconButton
                    size="small"
                    onClick={handleCloseFootnote}
                    aria-label="Close footnote"
                >
                    <CloseIcon fontSize="small" />
                </IconButton>
            </Box>
        </Box>
    );

    const renderActiveFootnoteBody = () => (
        <Box sx={{ px: 2.5, py: 2, overflowY: 'auto', flex: 1 }}>
            {currentFootnote ? (
                renderFootnoteContent(currentFootnote)
            ) : (
                <Typography variant="body2" color="text.secondary" sx={{ fontSize: `${footnoteFontSize}px`, lineHeight: 1.6 }}>
                    Footnote [{activeFootnoteId}] was not found in the pasted email. If your mail app clipped the end of the message, expand the full email and paste it again.
                </Typography>
            )}
        </Box>
    );

    const footnoteBadgeBg = alpha(theme.palette.primary.main, isDark ? 0.22 : 0.11);
    const footnoteBadgeHoverBg = alpha(theme.palette.primary.main, isDark ? 0.34 : 0.2);

    const contentStyles = {
        maxWidth: '100%',
        lineHeight: 1.72,
        fontSize: `${fontSize}px`,
        wordWrap: 'break-word',
        overflowWrap: 'break-word',
        '& p': { mt: 0, mb: 2 },
        '& h1, & h2, & h3, & h4, & h5, & h6': {
            mt: 3.5,
            mb: 1.75,
            lineHeight: 1.3,
        },
        '& ul, & ol': {
            pl: { xs: 2.5, sm: 4 },
            mb: 2,
        },
        '& li': {
            mb: 1,
        },
        '& blockquote': {
            mx: { xs: 0.75, sm: 2.5 },
            my: 2,
            pl: { xs: 1.75, sm: 2.25 },
            borderLeft: `3px solid ${theme.palette.divider}`,
            color: 'text.secondary',
        },
        '& table': {
            maxWidth: '100% !important',
            width: '100% !important',
            borderCollapse: 'collapse',
        },
        '& td, & th': {
            maxWidth: '100%',
            wordWrap: 'break-word',
            overflowWrap: 'break-word',
        },
        '& a': {
            color: 'primary.main',
            textDecoration: 'underline',
            textDecorationColor: alpha(theme.palette.primary.main, 0.4),
            textUnderlineOffset: '2px',
            '&:hover': {
                textDecorationColor: theme.palette.primary.main,
            },
        },
        '& img': {
            maxWidth: '100%',
            height: 'auto',
        },
        '& .footnote-ref, & .footnote-link': {
            display: 'inline-block',
            cursor: 'pointer',
            color: `${theme.palette.primary.main} !important`,
            backgroundColor: footnoteBadgeBg,
            fontWeight: 700,
            fontSize: '0.88em',
            lineHeight: 1.35,
            padding: '2px 7px',
            margin: '0 2px',
            borderRadius: '6px',
            textDecoration: 'none !important',
            verticalAlign: 'baseline',
            transition: 'background-color 0.15s ease, color 0.15s ease',
            WebkitTapHighlightColor: 'transparent',
            '&:hover': {
                backgroundColor: footnoteBadgeHoverBg,
            },
            '&:focus-visible': {
                outline: `2px solid ${theme.palette.primary.main}`,
                outlineOffset: '2px',
            },
            '&.active': {
                backgroundColor: `${theme.palette.primary.main} !important`,
                color: `${theme.palette.primary.contrastText} !important`,
            },
        },
    };

    const isFootnoteOpen = activeFootnoteId !== null;

    return (
        <>
            <Paper
                elevation={isMobile ? 0 : 1}
                square={isMobile}
                sx={{
                    px: { xs: 2, sm: 4, md: 5 },
                    py: { xs: 2.5, sm: 3.5, md: 4 },
                    borderRadius: { xs: 0, sm: 2 },
                    backgroundColor: 'background.paper',
                }}
            >
                <Box
                    ref={contentContainerRef}
                    onClick={isHtml ? handleContentClick : undefined}
                    onKeyDown={isHtml ? handleContentKeyDown : undefined}
                    sx={contentStyles}
                >
                    {isHtml ? (
                        <Box dangerouslySetInnerHTML={{ __html: processedContent }} />
                    ) : (
                        <Typography component="div" sx={{ whiteSpace: 'pre-wrap', fontSize: 'inherit', lineHeight: 'inherit' }}>
                            {renderPlainTextWithFootnotes(parsedEmail.mainContent)}
                        </Typography>
                    )}
                </Box>
            </Paper>

            {/* Mobile: Ergonomic Bottom Sheet for Footnotes */}
            {isMobile ? (
                <Drawer
                    anchor="bottom"
                    open={isFootnoteOpen}
                    onClose={handleCloseFootnote}
                    PaperProps={{
                        sx: {
                            borderTopLeftRadius: 16,
                            borderTopRightRadius: 16,
                            maxHeight: '70dvh',
                            display: 'flex',
                            flexDirection: 'column',
                            pb: 'env(safe-area-inset-bottom)',
                        },
                    }}
                >
                    <Box
                        aria-hidden="true"
                        sx={{
                            width: 36,
                            height: 4,
                            borderRadius: 2,
                            backgroundColor: 'divider',
                            mx: 'auto',
                            mt: 1.25,
                            mb: 0.25,
                            flexShrink: 0,
                        }}
                    />
                    {renderFootnoteHeader()}
                    {renderActiveFootnoteBody()}
                </Drawer>
            ) : (
                /* Desktop: Properly Anchored Popover */
                <Popover
                    open={Boolean(popoverAnchorEl && isFootnoteOpen)}
                    anchorEl={popoverAnchorEl}
                    onClose={handleCloseFootnote}
                    anchorOrigin={{
                        vertical: 'bottom',
                        horizontal: 'center',
                    }}
                    transformOrigin={{
                        vertical: 'top',
                        horizontal: 'center',
                    }}
                    PaperProps={{
                        sx: {
                            width: 'min(440px, calc(100vw - 32px))',
                            maxHeight: '60vh',
                            display: 'flex',
                            flexDirection: 'column',
                            border: `1px solid ${theme.palette.divider}`,
                            borderRadius: 2,
                            boxShadow: 6,
                        },
                    }}
                >
                    {renderFootnoteHeader()}
                    {renderActiveFootnoteBody()}
                </Popover>
            )}

            {/* All Footnotes Drawer */}
            <Drawer
                anchor={isMobile ? 'bottom' : 'right'}
                open={allFootnotesOpen}
                onClose={onCloseAllFootnotes}
                PaperProps={{
                    sx: isMobile
                        ? {
                            borderTopLeftRadius: 16,
                            borderTopRightRadius: 16,
                            maxHeight: '80dvh',
                            display: 'flex',
                            flexDirection: 'column',
                            pb: 'env(safe-area-inset-bottom)',
                        }
                        : {
                            width: 420,
                            maxWidth: '90vw',
                            display: 'flex',
                            flexDirection: 'column',
                        },
                }}
            >
                {isMobile && (
                    <Box
                        aria-hidden="true"
                        sx={{
                            width: 36,
                            height: 4,
                            borderRadius: 2,
                            backgroundColor: 'divider',
                            mx: 'auto',
                            mt: 1.25,
                            mb: 0.25,
                            flexShrink: 0,
                        }}
                    />
                )}
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        px: 2.5,
                        py: 1.5,
                        borderBottom: `1px solid ${theme.palette.divider}`,
                        flexShrink: 0,
                    }}
                >
                    <Typography variant="h6" sx={{ fontSize: '1.05rem', fontWeight: 700 }}>
                        All Footnotes ({parsedEmail.footnotes.length})
                    </Typography>
                    <IconButton size="small" onClick={onCloseAllFootnotes} aria-label="Close all footnotes">
                        <CloseIcon fontSize="small" />
                    </IconButton>
                </Box>

                <Box sx={{ overflowY: 'auto', px: 2.5, py: 2, flex: 1 }}>
                    {parsedEmail.footnotes.map((fn, idx) => (
                        <Box key={fn.id}>
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.75 }}>
                                <Typography variant="subtitle2" sx={{ fontWeight: 700, color: 'primary.main' }}>
                                    Footnote [{fn.id}]
                                </Typography>
                                <Button
                                    size="small"
                                    startIcon={<MyLocationIcon sx={{ fontSize: 15 }} />}
                                    onClick={() => handleJumpToFootnote(fn.id)}
                                    sx={{ fontSize: '0.75rem', py: 0.25 }}
                                >
                                    Jump to text
                                </Button>
                            </Box>
                            {renderFootnoteContent(fn)}
                            {idx < parsedEmail.footnotes.length - 1 && <Divider sx={{ my: 2 }} />}
                        </Box>
                    ))}
                </Box>
            </Drawer>
        </>
    );
};

export default EmailMainContent;