import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Divider, Stack, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { listScoresByMatch, type Score } from '../services/scoreService';
import { teamMemberRoleLabel, type TeamMember } from '../services/teamMemberService';
import type { Judge } from '../services/judgeService';
import type { Match } from '../services/matchService';

interface MatchDetailPanelProps {
  match: Match;
  tournamentId: string;
  sideAMembers?: TeamMember[];
  sideBMembers?: TeamMember[];
  judges?: Judge[];
  sideATeamName?: string;
  sideBTeamName?: string;
}

const MatchDetailPanel = ({
  match,
  sideAMembers = [],
  sideBMembers = [],
  judges = [],
  sideATeamName = '正方',
  sideBTeamName = '反方',
}: MatchDetailPanelProps) => {
  const navigate = useNavigate();
  const [scores, setScores] = useState<Score[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listScoresByMatch(match.id)
      .then((records) => {
        if (!cancelled) setScores(records);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [match.id, match.result, match.updatedAt]);

  const totalA = scores.reduce((sum, score) => sum + score.sideAScore, 0);
  const totalB = scores.reduce((sum, score) => sum + score.sideBScore, 0);
  const containsReconstructedScores = scores.some((score) => score.comments?.includes('展示补录'));
  const result = match.result || '';
  const judgeNameById = useMemo(
    () => Object.fromEntries(judges.map((judge) => [judge.id, judge.fullName])),
    [judges]
  );

  const matchRoster = (members: TeamMember[], idsOrNames: string[] | undefined) => {
    if (!idsOrNames?.length) return [];
    return idsOrNames
      .map((idOrName) => {
        const member = members.find((candidate) => candidate.id === idOrName || candidate.name === idOrName);
        return {
          key: member?.id || `source-${idOrName}`,
          name: member?.name || (/^[a-z0-9]{15}$/.test(idOrName) ? '参赛者' : idOrName),
          role: member ? teamMemberRoleLabel(member) : '',
        };
      });
  };
  const assignedJudges = judges.filter((judge) => match.judgeIds.includes(judge.id));
  const chairman = judges.find((judge) => judge.id === match.chairmanId);

  const renderSide = (side: 'A' | 'B', name: string, members: TeamMember[]) => {
    const roster = matchRoster(members, side === 'A' ? match.sideACompetingMembers : match.sideBCompetingMembers);
    const won = result.includes(side === 'A' ? '正方胜' : '反方胜');
    return <Box sx={{ flex: 1, minWidth: 0, p: 2.5, bgcolor: won ? '#f0f5f1' : '#f7f8f7', borderRadius: 2 }}>
      <Typography variant="caption" color="text.secondary">{side === 'A' ? '正方 / AFF' : '反方 / NEG'}{won ? ' · 胜方' : ''}</Typography>
      <Typography variant="h5" sx={{ mt: 1, overflowWrap: 'anywhere' }}>{name}</Typography>
      {roster.filter(m => m.name !== name).map(member => <Typography key={member.key} variant="body2" color="text.secondary" sx={{ mt: .5 }}>{member.name}</Typography>)}
    </Box>;
  };
  return (
    <Box>
      <Stack direction="row" spacing={1} sx={{ mb: 2.5, alignItems: 'center', flexWrap: 'wrap' }}>
        <Chip label={match.round || '对阵'} size="small" variant="outlined" />
        <Typography variant="body2" color="text.secondary">{result || '等待开赛'}</Typography>
        <Box sx={{ flex: 1 }} />
        <Button variant="contained" size="small" onClick={() => navigate(`/matches/${match.id}/room`)}>进入比赛房间 ↗</Button>
      </Stack>
      {match.topicId && <Typography sx={{ mb: 2 }}>{match.topicId}</Typography>}
      <Stack direction="row" spacing={1.5} sx={{ mb: 3 }}>
        {renderSide('A', sideATeamName, sideAMembers)}
        {renderSide('B', sideBTeamName, sideBMembers)}
      </Stack>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2, mb: 3 }}>
        {[
          ['评委', assignedJudges.map(j => j.fullName).join('、') || match.sourceJudgeText || '待分配'],
          ['主席 / 主控', [chairman?.fullName, match.hostName].filter(Boolean).join(' / ') || '待分配'],
          ['比赛时间', match.matchTime || match.scheduledAt || '待安排'],
          ['备赛时间', match.preparationTime || '以比赛房间计时为准'],
        ].map(([label, value]) => <Box key={label}><Typography variant="caption" color="text.secondary">{label}</Typography><Typography variant="body2" sx={{ mt: .5 }}>{value}</Typography></Box>)}
        {(match.meetingNumber || match.room) && <Box><Typography variant="caption" color="text.secondary">会议</Typography><Typography variant="body2">{match.room?.startsWith('http') ? <a href={match.room} target="_blank" rel="noopener noreferrer">打开会议 ↗</a> : match.meetingNumber || match.room}</Typography></Box>}
        {match.recordingUrl && <Button href={match.recordingUrl} target="_blank" rel="noopener noreferrer">观看录制 ↗</Button>}
      </Box>
      <Divider sx={{ mb: 2 }} />
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
        <Typography variant="subtitle2">评审结果</Typography>
        {!loading && scores.length > 0 && <Typography sx={{ fontSize: 24, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{totalA} <Box component="span" sx={{ color: 'text.disabled', mx: 1 }}>:</Box> {totalB}</Typography>}
      </Stack>
      {loading ? <CircularProgress size={20} /> : scores.length === 0 ? <Typography variant="body2" color="text.secondary">评分尚未公布</Typography> : <Box>
        {containsReconstructedScores && <Alert severity="info" sx={{ mb: 1 }}>逐评委分配为依照原表总票型补录的展示数据。</Alert>}
        {scores.map(score => <Box key={score.id} sx={{ py: 1.5, borderBottom: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" justifyContent="space-between" spacing={2}><Typography variant="body2">{judgeNameById[score.judgeId] || '评委'}</Typography><Typography variant="body2" fontWeight={600}>{score.sideAScore} : {score.sideBScore}</Typography></Stack>
          {score.comments && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: .5, whiteSpace: 'pre-wrap' }}>{score.comments}</Typography>}
        </Box>)}
      </Box>}
      {match.rulingReason && <Typography variant="body2" sx={{ mt: 2 }}>组委裁定 · {match.result}（{match.rulingReason}）</Typography>}
      {match.bestDebater && <Typography variant="body2" sx={{ mt: 2 }}>最佳辩手 · {match.bestDebater}</Typography>}
    </Box>
  );
};

export default MatchDetailPanel;
