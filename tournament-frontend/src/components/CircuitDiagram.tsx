import useMatchRoomStatuses from '../hooks/useMatchRoomStatuses';
import MatchLiveStatus from './MatchLiveStatus';
import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import type { Match } from '../services/matchService';

interface CircuitDiagramProps {
  matches: Match[];
  teamName: (teamId: string) => string;
  onMatchClick?: (match: Match) => void;
}

const CircuitDiagram = ({ matches, teamName, onMatchClick }: CircuitDiagramProps) => {
  const { statuses, connected } = useMatchRoomStatuses(matches.map(m => m.id));
  const rounds = new Map<string, Match[]>();
  matches.forEach((match) => {
    rounds.set(match.round || '第1轮', [...(rounds.get(match.round || '第1轮') || []), match]);
  });
  const columns = [...rounds.entries()].sort(([left], [right]) => {
    const a = Number(left.match(/\d+/)?.[0] || Number.MAX_SAFE_INTEGER);
    const b = Number(right.match(/\d+/)?.[0] || Number.MAX_SAFE_INTEGER);
    return a - b || left.localeCompare(right);
  });

  return (
    <Box sx={{ display: 'flex', gap: 2.5, alignItems: 'flex-start', maxWidth: '100%', overflowX: 'auto', pb: 2, mb: 1 }}>
      {columns.map(([round, roundMatches]) => (
        <Box key={round} sx={{ width: 232, minWidth: 232, flex: '0 0 232px' }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, color: 'text.secondary', mb: 1.5 }}>
            {round} <Box component="span" sx={{ ml: 1, fontWeight: 400, color: 'text.disabled' }}>{roundMatches.length} 场</Box>
          </Typography>
          <Stack spacing={1.25}>
            {roundMatches.map((match) => (
              <Paper
                key={match.id}
                variant="outlined"
                role={onMatchClick ? 'button' : undefined}
                tabIndex={onMatchClick ? 0 : undefined}
                onClick={() => onMatchClick?.(match)}
                onKeyDown={(event) => {
                  if (onMatchClick && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault();
                    onMatchClick(match);
                  }
                }}
                sx={{
                  p: 1.75,
                  minHeight: 150, borderRadius: 2,
                  overflow: 'hidden',
                  cursor: onMatchClick ? 'pointer' : 'default',
                  transition: 'border-color 120ms ease, box-shadow 120ms ease',
                  '&:hover': onMatchClick ? { borderColor: '#9caf9f', bgcolor: '#fafcfb' } : undefined,
                  '&:focus-visible': onMatchClick ? { outline: '2px solid', outlineColor: 'primary.main' } : undefined,
                }}
              >
                {match.sourceMatchCode && (
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.25 }}>
                    {match.sourceMatchCode}
                  </Typography>
                )}
                <Typography
                  variant="body2"
                  noWrap
                  title={`正方 ${teamName(match.sideAId)}`}
                  sx={{ fontWeight: 600, mb: 0.5 }}
                >
                  正方 {teamName(match.sideAId)}
                </Typography>
                <Typography
                  variant="body2"
                  noWrap
                  title={`反方 ${match.sideBId ? teamName(match.sideBId) : '轮空'}`}
                  sx={{ fontWeight: 600, mb: 1 }}
                >
                  反方 {match.sideBId ? teamName(match.sideBId) : '轮空'}
                </Typography>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 1, mt: 1 }}>
                  {match.result ? <Typography variant="caption" sx={{ color: '#356549', fontWeight: 500 }}>{match.result}</Typography> : <MatchLiveStatus status={statuses[match.id]} connected={connected} />}
                  <Button size="small" href={`/matches/${match.id}/room`} sx={{ minWidth: 0, flexShrink: 0, whiteSpace: 'nowrap', ml: 1, p: .5, fontSize: 12 }}
                    onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>入场 ↗</Button>
                </Stack>
              </Paper>
            ))}
          </Stack>
        </Box>
      ))}
    </Box>
  );
};

export default CircuitDiagram;
