import { useEffect, useState } from 'react';
import { Alert, Box, Button, Container, Link, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { getTournaments, type Tournament } from '../services/tournamentService';
import ResultArchiveManager from '../components/ResultArchiveManager';
import { hasAdminAccess } from '../services/accessService';
import { getFinishedTournaments, type FinishedTournament } from '../services/finishedTournaments';

const ink = '#252822';
const muted = '#73776c';
const line = '#d9dbd1';
const serif = '"Songti SC", "STSong", "Noto Serif CJK SC", serif';
const dateLabel = (date: string) => {
  const match = date?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}.${match[2]}.${match[3]}` : date;
};

export default function Home() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [archives, setArchives] = useState<FinishedTournament[]>([]);
  const [archiveError, setArchiveError] = useState('');
  const [manageArchives, setManageArchives] = useState(false);
  const loadArchives = () => getFinishedTournaments().then(setArchives).catch(() => setArchiveError('往期赛果暂时无法加载，请稍后重试'));
  useEffect(() => { void loadArchives(); }, []);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    getTournaments().then(data => { if (!cancelled) setTournaments(data); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);
  return <Box sx={{ bgcolor: '#ffffff', color: ink }}>
    <Container maxWidth="lg" sx={{ pb: 8 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr', alignItems: 'center', pt: { xs: 7, md: 9 }, pb: { xs: 6, md: 9 }, gap: 3 }}>
        <Box>
          <Typography sx={{ color: muted, fontSize: 11, letterSpacing: '.23em', mb: 4 }}>ADA · DEBATE & IDEAS</Typography>
          <Typography component="h1" sx={{ fontFamily: serif, fontWeight: 400, fontSize: { xs: 42, md: 64 }, lineHeight: 1.4, letterSpacing: '.04em', mb: 3 }}>让观点，相遇。</Typography>
          <Typography sx={{ color: muted, lineHeight: 2, fontSize: 15 }}>以语言交换思想，以思辨看见彼此。<br />在这里，找到你的下一场辩论。</Typography>
          <Button href="#events" sx={{ color: ink, borderBottom: `1px solid ${ink}`, borderRadius: 0, px: 0, pb: 1, mt: 4 }}>浏览赛事 <Box component="span" sx={{ ml: 4 }}>↓</Box></Button>
        </Box>

      </Box>
      <Box component="section" id="events" sx={{ scrollMarginTop: 30 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ pb: 2, borderBottom: `1px solid ${ink}` }}>
          <Typography component="h2" sx={{ fontFamily: serif, fontSize: 27, fontWeight: 500 }}>赛事日历</Typography>
          <Typography sx={{ fontSize: 11, color: muted, letterSpacing: '.12em' }}>TOURNAMENTS / {String(tournaments.length).padStart(2, '0')}</Typography>
        </Stack>
        {loading && <Typography sx={{ py: 5, color: muted }}>正在载入赛事…</Typography>}
        {!loading && !tournaments.length && <Alert severity="info" sx={{ my: 3 }}>暂无已发布赛事，请稍后再来。</Alert>}
        {tournaments.map((tournament, index) => <Box component="article" key={tournament.id} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '185px minmax(0,1fr) 108px' }, gap: { xs: 2, md: 4 }, py: { xs: 3, md: 4 }, borderBottom: `1px solid ${line}`, alignItems: 'start' }}>
          <Box>
            <Typography sx={{ fontSize: 11, letterSpacing: '.12em', color: muted, mb: 1.5 }}>{String(index + 1).padStart(2, '0')} / 赛事时间</Typography>
            <Typography sx={{ fontSize: 18, fontVariantNumeric: 'tabular-nums' }}>{dateLabel(tournament.startDate || tournament.date) || '时间待公布'}</Typography>
            {tournament.endDate && tournament.endDate !== tournament.startDate && <Typography sx={{ fontSize: 13, color: muted, mt: .5 }}>至 {dateLabel(tournament.endDate)}</Typography>}
            {tournament.registrationDeadline && <Typography sx={{ fontSize: 12, color: muted, mt: 1.5 }}>报名截止 {dateLabel(tournament.registrationDeadline)}</Typography>}
          </Box>
          <Box>
            <Stack direction="row" spacing={1} sx={{ mb: 1.5, color: muted, fontSize: 12 }}><span>{tournament.playersPerTeam === 1 ? '个人赛' : tournament.type || '辩论赛'}</span><span>·</span><span>{tournament.location || '地点待公布'}</span></Stack>
            <Typography component="h3" sx={{ fontSize: { xs: 21, md: 24 }, fontWeight: 500, lineHeight: 1.5, mb: 1.5 }}>
              <Link component={RouterLink} to={`/tournaments/${tournament.id}`} color="inherit" underline="hover">{tournament.name || tournament.title}</Link>
            </Typography>
            <Typography sx={{ fontSize: 14, color: muted, lineHeight: 1.9, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{tournament.description}</Typography>
          </Box>
          <Link component={RouterLink} to={`/tournaments/${tournament.id}`} sx={{ color: ink, fontSize: 13, mt: { md: 4.5 }, whiteSpace: 'nowrap' }} underline="hover">赛事详情 ↗</Link>
        </Box>)}
      </Box>
      <Box component="section" sx={{ mt: 8 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ pb: 2, borderBottom: `1px solid ${ink}` }}>
          <Typography component="h2" sx={{ fontFamily: serif, fontSize: 27, fontWeight: 500 }}>往期赛果</Typography>
          <Stack direction="row" spacing={2} alignItems="center">{hasAdminAccess() && <Button size="small" color="inherit" onClick={() => setManageArchives(true)}>管理赛果</Button>}<Link href="https://cowwwww.github.io/" target="_blank" rel="noreferrer" sx={{ color: muted, fontSize: 12 }} underline="hover">ArcX 档案 ↗</Link></Stack>
        </Stack>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '1fr 1fr 1fr' }, columnGap: 4 }}>
          {archives.map(item => <Link key={item.id} href={item.link} target="_blank" rel="noreferrer" underline="none" sx={{ color: ink, display: 'flex', gap: 2, alignItems: 'baseline', py: 2.5, borderBottom: `1px solid ${line}`, '&:hover': { color: '#687353' } }}>
            <Typography component="span" sx={{ fontSize: 12, color: muted }}>{item.year}</Typography>
            <Typography component="span" sx={{ fontSize: 14, flex: 1 }}>{item.title}</Typography><span>↗</span>
          </Link>)}
        </Box>
        {archiveError && <Alert severity="warning">{archiveError}</Alert>}
      </Box>
      {manageArchives && <ResultArchiveManager onClose={() => setManageArchives(false)} onSaved={() => { setArchiveError(''); void loadArchives(); }} />}
    </Container>
  </Box>;
}
