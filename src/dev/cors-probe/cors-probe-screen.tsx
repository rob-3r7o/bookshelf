import { useState } from 'react';
import {
  Alert,
  Button,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { probeCases } from './probe-cases';
import { formatResultsMarkdown, runProbe, type ProbeResult } from './run-probe';

export default function CorsProbeScreen() {
  const [results, setResults] = useState<ProbeResult[]>([]);
  const [running, setRunning] = useState(false);
  const [copyError, setCopyError] = useState('');

  const run = async () => {
    setRunning(true);
    setResults([]);
    try {
      setResults(await runProbe(probeCases));
    } finally {
      setRunning(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(formatResultsMarkdown(results));
      setCopyError('');
    } catch (error) {
      setCopyError(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <Stack component="main" spacing={2} sx={{ p: 3 }}>
      <Typography variant="h4">OpenLibrary CORS probe</Typography>
      <Stack direction="row" spacing={1}>
        <Button variant="contained" onClick={() => void run()} disabled={running}>
          {running ? 'Running…' : 'Run'}
        </Button>
        <Button variant="outlined" onClick={() => void copy()} disabled={results.length === 0}>
          Copy as Markdown
        </Button>
      </Stack>
      {copyError && <Alert severity="error">Copy failed: {copyError}</Alert>}
      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              {[
                'Case',
                'Method',
                'Status',
                'Final URL',
                'Redirected',
                'Readable',
                'Decoded',
                'Size',
                'Error',
              ].map((h) => (
                <TableCell key={h}>{h}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {results.map((r, i) => (
              <TableRow key={`${r.caseId}-${r.method}-${i}`}>
                <TableCell>{r.caseLabel}</TableCell>
                <TableCell>{r.method}</TableCell>
                <TableCell>{r.status ?? '—'}</TableCell>
                <TableCell>{r.finalUrl ?? '—'}</TableCell>
                <TableCell>{r.redirected === null ? '—' : String(r.redirected)}</TableCell>
                <TableCell>{String(r.readable)}</TableCell>
                <TableCell>{r.decoded === null ? '—' : String(r.decoded)}</TableCell>
                <TableCell>{r.size ?? '—'}</TableCell>
                <TableCell>{r.error ?? r.failure ?? '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Stack>
  );
}
