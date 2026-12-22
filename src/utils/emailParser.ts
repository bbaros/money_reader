import { ParsedEmail, Footnote } from './types';

export class EmailParseError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'EmailParseError';
    }
}

function normalizeInlineWhitespace(text: string): string {
    return text.replace(/\s+/g, ' ').trim();
}

function stripLeadingFootnoteNumber(text: string, id: number): string {
    const pattern = new RegExp(`^\\s*\\[${id}\\]\\s*`);
    return text.replace(pattern, '').trim();
}

function stripHtmlTags(html: string): string {
    if (typeof document === 'undefined') {
        return normalizeInlineWhitespace(html.replace(/<[^>]*>/g, ' '));
    }

    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;

    // Preserve paragraph breaks between block elements while collapsing raw HTML indentation.
    const blocks = tempDiv.querySelectorAll('p, div, li, blockquote');
    if (blocks.length > 0) {
        const paragraphs: string[] = [];
        const walk = (node: Node) => {
            if (node.nodeType === Node.ELEMENT_NODE) {
                const el = node as HTMLElement;
                const tag = el.tagName.toLowerCase();
                if (['script', 'style', 'iframe'].includes(tag)) return;
                if (tag === 'p' || tag === 'li' || tag === 'blockquote') {
                    const text = normalizeInlineWhitespace(el.textContent || '');
                    if (text) paragraphs.push(text);
                    return;
                }
                el.childNodes.forEach(walk);
            } else if (node.nodeType === Node.TEXT_NODE) {
                const text = normalizeInlineWhitespace(node.textContent || '');
                if (text) paragraphs.push(text);
            }
        };
        tempDiv.childNodes.forEach(walk);
        if (paragraphs.length > 0) {
            return paragraphs.join('\n\n');
        }
    }

    return normalizeInlineWhitespace(tempDiv.textContent || tempDiv.innerText || '');
}

function sanitizeFootnoteHtml(html: string, id: number): string | undefined {
    if (typeof document === 'undefined') {
        return undefined;
    }

    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;

    // Remove unsafe or non-content tags.
    tempDiv.querySelectorAll('script, style, iframe, object, embed, form').forEach(el => el.remove());

    // Remove empty anchor targets like <a name="footnote-1"></a>.
    tempDiv.querySelectorAll('a').forEach(anchor => {
        const href = (anchor.getAttribute('href') || '').trim();
        if (!href && !(anchor.textContent || '').trim()) {
            anchor.remove();
        }
    });

    // Clean attributes and make external links open safely in a new tab.
    tempDiv.querySelectorAll('*').forEach(el => {
        Array.from(el.attributes).forEach(attr => {
            const name = attr.name.toLowerCase();
            if (name.startsWith('on') || ['style', 'class', 'id', 'width', 'height', 'bgcolor', 'align'].includes(name)) {
                el.removeAttribute(attr.name);
            }
        });

        if (el.tagName.toLowerCase() === 'a') {
            const href = (el.getAttribute('href') || '').trim();
            if (/^\s*(?:javascript|data):/i.test(href)) {
                el.removeAttribute('href');
            } else if (href && !href.startsWith('#')) {
                el.setAttribute('target', '_blank');
                el.setAttribute('rel', 'noopener noreferrer');
            }
        }
    });

    // Collapse HTML source indentation inside text nodes and strip leading "[id]" once.
    const leadingPattern = new RegExp(`^\\s*\\[${id}\\]\\s*`);
    let strippedPrefix = false;
    const walker = document.createTreeWalker(tempDiv, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
        textNodes.push(current as Text);
        current = walker.nextNode();
    }
    for (const node of textNodes) {
        let value = (node.nodeValue || '').replace(/[\r\n\t\u00A0]+/g, ' ').replace(/ {2,}/g, ' ');
        if (!strippedPrefix && value.trim().length > 0) {
            const updated = value.replace(leadingPattern, '');
            if (updated !== value) {
                value = updated;
            }
            strippedPrefix = true;
        }
        node.nodeValue = value;
    }

    // Remove empty block wrappers left over after cleaning (preserve inline spacing).
    tempDiv.querySelectorAll('p, div').forEach(el => {
        if (!el.querySelector('img, br') && !(el.textContent || '').trim()) {
            el.remove();
        }
    });

    const cleaned = tempDiv.innerHTML.trim();
    return cleaned || undefined;
}

function convertHtmlToDisplayHtml(html: string): string {
    let cleanHtml = html;

    cleanHtml = cleanHtml.replace(/<(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    cleanHtml = cleanHtml.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    cleanHtml = cleanHtml.replace(/style\s*=\s*"[^"]*"/gi, '');
    cleanHtml = cleanHtml.replace(/class\s*=\s*"[^"]*"/gi, '');
    cleanHtml = cleanHtml.replace(/<o:p[^>]*>.*?<\/o:p>/gi, '');
    cleanHtml = cleanHtml.replace(/<span[^>]*><\/span>/gi, '');

    // Normalize linked footnote references, including Gmail-prefixed anchors.
    cleanHtml = cleanHtml.replace(
        /<a\b([^>]*?)href\s*=\s*(["'])[^"']*footnote[-_]?\d+[^"']*\2([^>]*)>(.*?)<\/a>/gi,
        (match, beforeHref, _quote, afterHref, linkText) => {
            const href = match.match(/href\s*=\s*(["'])[^"']*footnote[-_]?\d+[^"']*\1/i)?.[0] || '';
            const id = href.match(/footnote[-_]?(\d+)/i)?.[1];
            if (!id) return match;
            return `<a${beforeHref}href="#footnote-${id}"${afterHref} class="footnote-link" data-footnote-id="${id}">${linkText}</a>`;
        }
    );

    // Also link plain <sup>[1]</sup> references, without nesting existing anchors.
    cleanHtml = cleanHtml.replace(
        /<sup\b[^>]*>\s*\[(\d+)\]\s*<\/sup>/gi,
        (match, id: string, offset: number, source: string) => {
            const precedingHtml = source.slice(0, offset);
            if (precedingHtml.lastIndexOf('<a') > precedingHtml.lastIndexOf('</a>')) {
                return match;
            }
            return `<a href="#footnote-${id}" class="footnote-link" data-footnote-id="${id}">[${id}]</a>`;
        }
    );

    // Ensure external links open in a new tab so mobile readers don't lose their place.
    cleanHtml = cleanHtml.replace(
        /<a\b([^>]*?)href\s*=\s*(["'])(https?:\/\/[^"']+)\2([^>]*)>/gi,
        (_match, beforeHref: string, quote: string, url: string, afterHref: string) => {
            const attrs = `${beforeHref} ${afterHref}`;
            const hasTarget = /\btarget\s*=/i.test(attrs);
            const hasRel = /\brel\s*=/i.test(attrs);
            const extraTarget = hasTarget ? '' : ' target="_blank"';
            const extraRel = hasRel ? '' : ' rel="noopener noreferrer"';
            return `<a${beforeHref}href=${quote}${url}${quote}${afterHref}${extraTarget}${extraRel}>`;
        }
    );

    return cleanHtml;
}

function extractNewsletterBody(html: string): string {
    if (typeof document !== 'undefined') {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = html;
        const wrapperTable = tempDiv.querySelector('table[id$="wrapper"]');
        if (wrapperTable) {
            return wrapperTable.outerHTML;
        }
    }
    return html;
}

/** Remove Bloomberg's footer and any trailing content from the email. */
function removeEmailFooter(html: string): string {
    const footerPatterns = [
        /You\s+received\s+this\s+message\s+because\s+you\s+are\s+subscribed\s+to\s+Bloomberg(?:’|&#8217;|&rsquo;|'|&#39;)s\s+Money\s+Stuff\s+newsletter\./i,
        /<p\b[^>]*>(?:(?!<\/p>)[\s\S])*?\bFollow\s+Us\b(?:(?!<\/p>)[\s\S])*?<\/p>/i
    ];
    const footerPositions = footerPatterns
        .map(pattern => pattern.exec(html)?.index)
        .filter((position): position is number => position !== undefined);

    return footerPositions.length > 0
        ? html.substring(0, Math.min(...footerPositions)).trim()
        : html;
}

const subscriptionDelimiter = /If\s+you(?:’|&#8217;|&rsquo;|'|&#39;)d\s+like\s+to\s+get\s+Money\s+Stuff/i;

/** Locate a keyed footnote or a paragraph/div whose text begins with a numbered note. */
function findFirstFootnoteMatch(html: string): number {
    const footnoteDefinition = /<(?:div\b[^>]*\bid\s*=\s*["'][^"']*footnote[-_]?\d+|a\b[^>]*\bname\s*=\s*["'][^"']*footnote[-_]?\d+|(?:p|div)\b[^>]*>\s*(?:(?:<[^>]*>)\s*)*\[\d+\]\s+)/i;
    return html.search(footnoteDefinition);
}

export const parseMatthewLevineEmail = (htmlContent: string): ParsedEmail => {
    if (!htmlContent || htmlContent.trim().length === 0) {
        throw new EmailParseError('Email content is empty');
    }

    const isHtml = /<[a-z][\s\S]*>/i.test(htmlContent);
    let contentToProcess = isHtml ? extractNewsletterBody(htmlContent) : htmlContent;
    contentToProcess = removeEmailFooter(contentToProcess);

    let mainContent = '';
    let footnotesSection = '';

    if (isHtml) {
        const textContent = stripHtmlTags(contentToProcess);
        const textDelimiterMatch = textContent.search(subscriptionDelimiter);
        let delimiterMatch = -1;

        if (textDelimiterMatch !== -1) {
            const delimiterText = textContent.substring(textDelimiterMatch, textDelimiterMatch + 50);
            const delimiterWords = delimiterText.split(/\s+/).slice(0, 6).join('\\s+');
            const htmlDelimiterPattern = new RegExp(
                delimiterWords.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
                'i'
            );
            delimiterMatch = contentToProcess.search(htmlDelimiterPattern);
            if (delimiterMatch === -1) {
                delimiterMatch = contentToProcess.search(subscriptionDelimiter);
            }
        }

        const firstFootnoteMatch = findFirstFootnoteMatch(contentToProcess);
        if (firstFootnoteMatch !== -1 && (delimiterMatch === -1 || firstFootnoteMatch < delimiterMatch)) {
            mainContent = contentToProcess.substring(0, firstFootnoteMatch).trim();
            footnotesSection = contentToProcess.substring(firstFootnoteMatch).trim();
        } else if (delimiterMatch !== -1) {
            mainContent = contentToProcess.substring(0, delimiterMatch).trim();
            footnotesSection = contentToProcess.substring(delimiterMatch).trim();
        } else {
            return parseGenericFootnotes(contentToProcess);
        }

        mainContent = convertHtmlToDisplayHtml(mainContent);
    } else {
        const delimiterMatch = contentToProcess.search(subscriptionDelimiter);
        if (delimiterMatch === -1) {
            return parseGenericFootnotes(contentToProcess);
        }

        mainContent = contentToProcess.substring(0, delimiterMatch).trim();
        footnotesSection = contentToProcess.substring(delimiterMatch).trim();
    }

    const footnotes = extractFootnotes(footnotesSection, isHtml);
    if (mainContent.length === 0) {
        throw new EmailParseError('No main content found before the subscription section');
    }

    return { mainContent, footnotes };
};

const parseGenericFootnotes = (htmlContent: string): ParsedEmail => {
    const firstFootnoteMatch = findFirstFootnoteMatch(htmlContent);
    let mainContent = '';
    let footnotesSection = '';

    if (firstFootnoteMatch !== -1) {
        mainContent = htmlContent.substring(0, firstFootnoteMatch).trim();
        footnotesSection = htmlContent.substring(firstFootnoteMatch).trim();
    } else {
        const footnotesSeparators = [
            /<h[1-6][^>]*>footnotes?<\/h[1-6]>/i,
            /footnotes?:/i,
            /<p[^>]*id\s*=\s*["']?footnote/i
        ];

        let separatorMatch = -1;
        let separatorLength = 0;
        for (const separator of footnotesSeparators) {
            const match = htmlContent.search(separator);
            if (match !== -1) {
                separatorMatch = match;
                separatorLength = htmlContent.match(separator)?.[0].length ?? 0;
                break;
            }
        }

        if (separatorMatch !== -1) {
            mainContent = htmlContent.substring(0, separatorMatch).trim();
            footnotesSection = htmlContent.substring(separatorMatch + separatorLength).trim();
        } else {
            mainContent = htmlContent;
        }
    }

    const footnotes = extractGenericFootnotes(footnotesSection);
    mainContent = convertHtmlToDisplayHtml(mainContent);
    return { mainContent, footnotes };
};

/** Extract Bloomberg footnotes from ids, named anchors, and plain numbered paragraphs. */
function extractBloombergFootnotes(footnotesSection: string): Footnote[] {
    if (!footnotesSection || typeof document === 'undefined') {
        return [];
    }

    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = footnotesSection;
    const footnotes: Footnote[] = [];
    const foundIds = new Set<number>();

    const addFootnote = (idValue: string, rawHtml: string) => {
        const idMatch = idValue.match(/footnote[-_]?(\d+)/i) || idValue.match(/^\[(\d+)\]/);
        if (!idMatch) return;

        const id = parseInt(idMatch[1], 10);
        const content = stripLeadingFootnoteNumber(stripHtmlTags(rawHtml), id);
        if (content && !foundIds.has(id)) {
            foundIds.add(id);
            const htmlContent = sanitizeFootnoteHtml(rawHtml, id);
            footnotes.push({ id, content, htmlContent, originalHtml: rawHtml });
        }
    };

    tempDiv.querySelectorAll('div[id*="footnote"]').forEach(div => {
        addFootnote(div.id, div.innerHTML);
    });

    tempDiv.querySelectorAll('a[name*="footnote"]').forEach(anchor => {
        if (anchor.closest('div[id*="footnote"]')) return;
        const container = anchor.closest('p, div, li') || anchor.parentElement;
        if (container) addFootnote(anchor.getAttribute('name') || '', container.innerHTML);
    });

    // Bloomberg's newer format has no identifying attributes; capture numbered note blocks.
    tempDiv.querySelectorAll('p, div').forEach(element => {
        const text = (element.textContent || '').trim();
        const match = text.match(/^\[(\d+)\]\s+/);
        if (match && !foundIds.has(parseInt(match[1], 10))) {
            addFootnote(match[0], element.innerHTML);
        }
    });

    return footnotes.sort((a, b) => a.id - b.id);
}

const extractGenericFootnotes = (footnotesSection: string): Footnote[] =>
    extractBloombergFootnotes(footnotesSection);

const extractFootnotes = (footnotesSection: string, isHtml: boolean): Footnote[] => {
    if (isHtml) {
        return extractBloombergFootnotes(footnotesSection);
    }

    const footnotes: Footnote[] = [];
    const footnoteRegex = /^\[(\d+)\]\s*(.*?)(?=^\[\d+\]|\s*$)/gms;
    let currentMatch;
    while ((currentMatch = footnoteRegex.exec(footnotesSection)) !== null) {
        const id = parseInt(currentMatch[1], 10);
        const content = currentMatch[2].trim();
        if (content) {
            footnotes.push({ id, content, originalHtml: currentMatch[0] });
        }
    }
    return footnotes.sort((a, b) => a.id - b.id);
};

export const findFootnoteReferences = (content: string): number[] => {
    const referenceRegex = /\[(\d+)\]/g;
    const references: number[] = [];

    let currentMatch;
    while ((currentMatch = referenceRegex.exec(content)) !== null) {
        const id = parseInt(currentMatch[1], 10);
        if (!references.includes(id)) {
            references.push(id);
        }
    }

    return references.sort((a, b) => a - b);
};

export const highlightFootnoteReferences = (content: string): string => {
    // The React component handles rendering the clickable footnote references.
    return content.replace(/\[(\d+)\]/g, (match, id) =>
        `<span class="footnote-ref" data-footnote-id="${id}">${match}</span>`
    );
};
