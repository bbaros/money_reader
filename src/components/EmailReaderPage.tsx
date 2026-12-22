import React from 'react';
import { Box } from '@mui/material';
import { ParsedEmail } from '../utils/types';
import EmailMainContent from './EmailMainContent';

interface EmailReaderPageProps {
    parsedEmail: ParsedEmail;
    activeFootnoteId: number | null;
    onFootnoteClick: (footnoteId: number | null) => void;
    fontSize: number;
    allFootnotesOpen: boolean;
    onCloseAllFootnotes: () => void;
}

const EmailReaderPage: React.FC<EmailReaderPageProps> = ({
    parsedEmail,
    activeFootnoteId,
    onFootnoteClick,
    fontSize,
    allFootnotesOpen,
    onCloseAllFootnotes,
}) => {
    return (
        <Box sx={{ width: '100%' }}>
            <EmailMainContent
                parsedEmail={parsedEmail}
                onFootnoteClick={onFootnoteClick}
                activeFootnoteId={activeFootnoteId}
                fontSize={fontSize}
                allFootnotesOpen={allFootnotesOpen}
                onCloseAllFootnotes={onCloseAllFootnotes}
            />
        </Box>
    );
};

export default EmailReaderPage;
