import pb from '../services/pocketbase';
import { hasAdminAccess } from '../services/accessService';
import TournamentParticipants from '../components/TournamentParticipants';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Container,
  Typography,
  Paper,
  Box,
  Chip,
  Stack,
  Divider,
  Grid,
  Tabs,
  Tab,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from '@mui/material';
import { getTournamentById, type Tournament } from '../services/tournamentService';
import { listRegistrationsByTournament, type Registration } from '../services/registrationService';
import { listMatchesByTournament, type Match } from '../services/matchService';
import { getTournamentTeamMembers, type TeamMember } from '../services/teamMemberService';
import { listJudges, type Judge } from '../services/judgeService';
import MatchDetailPanel from '../components/MatchDetailPanel';
import CircuitDiagram from '../components/CircuitDiagram';
import { getCircuit } from '../services/circuitService';

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props;

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`tournament-tabpanel-${index}`}
      aria-labelledby={`tournament-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ py: 2 }}>{children}</Box>}
    </div>
  );
}

const TournamentDetail = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [judges, setJudges] = useState<Judge[]>([]);
  const [tabValue, setTabValue] = useState(0);

  const [dialogMatchId, setDialogMatchId] = useState<string | null>(null);
  const teamName = (teamId: string) => registrations.find(r => r.id === teamId)?.teamName || teamMembers.find(m => m.registrationId === teamId)?.name || '待定';
  const dialogMatch = matches.find((match) => match.id === dialogMatchId);

  const loadRevision = useRef(0);
  const loadTournament = useCallback(async (tournamentId: string) => {
    const revision = ++loadRevision.current;
    try {
      const data = await getTournamentById(tournamentId);

      const [regData, matchData, memberData, judgeData, circuit, publicRoster] = await Promise.all([
        hasAdminAccess() ? listRegistrationsByTournament(tournamentId) : Promise.resolve<Registration[]>([]),
        listMatchesByTournament(tournamentId),
        hasAdminAccess() ? getTournamentTeamMembers(tournamentId) : Promise.resolve<TeamMember[]>([]),
        listJudges(tournamentId),
        getCircuit(tournamentId),
        pb.send<{ registrations: Array<{ id: string; teamName: string }>; members: Array<{ id: string; registrationId: string; name: string }> }>(`/api/tournaments/${tournamentId}/roster`, { method: 'GET' }).catch(() => ({ registrations: [], members: [] })),
      ]);
      if (revision !== loadRevision.current) return;
      for (const r of publicRoster.registrations) {
        if (!regData.some(item => item.id === r.id)) regData.push({ ...r, tournamentId, participants: [], status: 'approved', paymentStatus: 'pending', createdAt: '', updatedAt: '' });
      }
      for (const m of publicRoster.members) {
        if (!memberData.some(item => item.id === m.id)) memberData.push({ ...m, tournamentId, role: 'member', createdAt: '', updatedAt: '' });
      }
      setTournament(data);
      const circuitMatches = new Map(
        (circuit?.rounds.flatMap((round) => round.matches) || []).map((match) => [match.id, match])
      );
      const visibleMatches = matchData.map((match) => ({
        ...match,
        result: circuitMatches.get(match.id)?.result || match.result,
      }));

      const finalRegData = regData.filter(registration => registration.status === 'approved');
      const visibleTeamIds = new Set([
        ...finalRegData.map((registration) => registration.id),
        ...visibleMatches.flatMap((match) => [match.sideAId, match.sideBId]),
      ]);
      setRegistrations(finalRegData);
      setMatches(visibleMatches);
      setTeamMembers(memberData.filter((member) => visibleTeamIds.has(member.registrationId)));
      const assigned = new Set(visibleMatches.flatMap(m => [...m.judgeIds, m.chairmanId]));
      setJudges(judgeData.filter(j => assigned.has(j.id) || (j.tournamentId === tournamentId && j.status === 'approved')));
    } catch (error) {
      console.error('Error loading tournament:', error);
    } finally {
      if (revision === loadRevision.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setTournament(null);
    setMatches([]);

    setDialogMatchId(null);
    let disposed = false;
    const stops: Array<() => void> = [];
    const refresh = () => { if (!disposed) void loadTournament(id); };
    refresh();
    for (const collection of ['matches', 'judge_scores', 'judges', 'team_members', 'registrations']) {
      pb.collection(collection).subscribe('*', refresh)
        .then(stop => { if (disposed) stop(); else stops.push(stop); })
        .catch(error => console.error('赛事实时更新连接失败', error));
    }
    const interval = window.setInterval(refresh, 15000);
    return () => { disposed = true; ++loadRevision.current; stops.forEach(stop => stop()); window.clearInterval(interval); };
  }, [id, loadTournament]);
  const registrationOpen = useMemo(() => {
    if (!tournament || ['active', 'completed', 'closed'].includes(tournament.status)) return false;
    if (!tournament.registrationDeadline) return true;
    const deadline = new Date(tournament.registrationDeadline).getTime();
    return Number.isNaN(deadline) || deadline >= Date.now();
  }, [tournament]);

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'upcoming': return '即将开始';
      case 'active': return '进行中';
      case 'completed': return '已结束';
      case 'registration_open': return '报名中';
      default: return status;
    }
  };

  const getStatusColor = (status: string): 'success' | 'primary' | 'warning' | 'default' => {
    switch (status) {
      case 'active': return 'success';
      case 'upcoming': return 'primary';
      case 'registration_open': return 'warning';
      default: return 'default';
    }
  };

  if (loading) {
    return (
      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Typography>加载中...</Typography>
      </Container>
    );
  }

  if (!tournament) {
    return (
      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Typography>赛事未找到</Typography>
      </Container>
    );
  }

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Paper elevation={0} sx={{ p: { xs: 2, md: 3.5 }, border: '1px solid #e7ebe8', borderRadius: 3 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2, pb: 3, mb: 1 }}>
          <Box sx={{ flex: '1 1 400px' }}><Typography variant="h4" sx={{ fontWeight: 600, lineHeight: 1.4, mb: 1.5 }}>{tournament.name || tournament.title}</Typography>
            <Stack direction="row" spacing={1}>{tournament.type && <Chip size="small" variant="outlined" label={tournament.type} />}<Chip size="small" label={getStatusLabel(tournament.status)} color={getStatusColor(tournament.status)} /></Stack>
          </Box>
          <Box sx={{ width: { xs: '100%', sm: 220 } }}><Button fullWidth size="large" variant="contained" disabled={!registrationOpen} onClick={() => navigate(`/tournaments/${tournament.id}/register`)} sx={{ py: 1.1, borderRadius: 2, fontSize: 14, boxShadow: 'none', bgcolor: '#142d23', '&:hover': { bgcolor: '#234c3b' } }}>{registrationOpen ? '立即报名参赛  →' : '报名已关闭'}</Button><Typography variant="caption" color="text.secondary" display="block" textAlign="center" sx={{ mt: 1 }}>填写报名资料，加入本届赛事</Typography></Box>
        </Box>

        <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 1 }}>
          <Tabs
            value={tabValue}
            onChange={(_, newValue) => setTabValue(newValue)}
            aria-label="tournament information tabs"
            variant="scrollable"
            scrollButtons="auto"
            sx={{
              '& .MuiTab-root': {
                minWidth: 100,
                fontSize: '0.9rem',
                fontWeight: 500,
              }
            }}
          >
            <Tab label="赛事信息" />
            <Tab label={tournament.playersPerTeam === 1 ? "选手信息" : "队伍信息"} />
            <Tab label="评委信息" />
            <Tab label="比赛对阵" />
          </Tabs>
        </Box>

        {/* Tab 0: Tournament Info (dynamic from PocketBase) */}
        <TabPanel value={tabValue} index={0}>
          <Typography variant="h4" sx={{ fontWeight: 600, mb: 2, textAlign: 'left' }}>
            赛事概览
          </Typography>

          <Stack spacing={3}>
            {tournament.description && (
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 1 }}>赛事简介</Typography>
                <Typography variant="body1" sx={{ whiteSpace: 'pre-wrap' }}>
                  {tournament.description}
              </Typography>
              </Box>
            )}

            <Divider />

            <Box>
              <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 2 }}>赛事信息</Typography>
              <Grid container spacing={2}>
                <Grid item xs={12} sm={6}>
                  <Typography variant="body1"><strong>赛事名称:</strong> {tournament.name || tournament.title}</Typography>
                </Grid>
                {tournament.type && (
                  <Grid item xs={12} sm={6}>
                    <Typography variant="body1"><strong>赛事类型:</strong> {tournament.type}</Typography>
                  </Grid>
                )}
                {tournament.organizer && (
                  <Grid item xs={12} sm={6}>
                    <Typography variant="body1"><strong>主办方:</strong> {tournament.organizer}</Typography>
                  </Grid>
                )}
                {tournament.location && (
                  <Grid item xs={12} sm={6}>
                    <Typography variant="body1"><strong>地点:</strong> {tournament.location}</Typography>
                  </Grid>
                )}
                {tournament.startDate && (
                  <Grid item xs={12} sm={6}>
                    <Typography variant="body1"><strong>开始时间:</strong> {new Date(tournament.startDate).toLocaleDateString('zh-CN')}</Typography>
                  </Grid>
                )}
                {tournament.endDate && (
                  <Grid item xs={12} sm={6}>
                    <Typography variant="body1"><strong>结束时间:</strong> {new Date(tournament.endDate).toLocaleDateString('zh-CN')}</Typography>
                  </Grid>
                )}
                {tournament.registrationDeadline && (
                  <Grid item xs={12} sm={6}>
                    <Typography variant="body1"><strong>报名截止:</strong> {new Date(tournament.registrationDeadline).toLocaleDateString('zh-CN')}</Typography>
                  </Grid>
                )}
                {tournament.totalTeams ? (
                  <Grid item xs={12} sm={6}>
                    <Typography variant="body1"><strong>赛事规模:</strong> {tournament.totalTeams} {tournament.playersPerTeam === 1 ? '位选手' : '支队伍'}</Typography>
                  </Grid>
                ) : null}
                {tournament.playersPerTeam ? (
                  <Grid item xs={12} sm={6}>
                    <Typography variant="body1"><strong>每场上场人数:</strong> {tournament.playersPerTeam} 人/队</Typography>
                  </Grid>
                ) : null}
                {tournament.price !== undefined && tournament.price > 0 && (
                  <Grid item xs={12} sm={6}>
                    <Typography variant="body1"><strong>报名费用:</strong> ¥{tournament.price}</Typography>
                  </Grid>
                )}
              </Grid>
            </Box>

            {tournament.award && (
              <>
                <Divider />
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 1 }}>赛果与奖项</Typography>
                  <Typography variant="body1" sx={{ whiteSpace: 'pre-wrap' }}>{tournament.award}</Typography>
            </Box>
              </>
            )}

            {tournament.bestSpeakerStats?.length ? (
              <>
                <Divider />
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 1 }}>最佳辩手票数统计</Typography>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>排名</TableCell>
                        <TableCell>选手</TableCell>
                        <TableCell>统计</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {tournament.bestSpeakerStats.map((speaker) => (
                        <TableRow key={`${speaker.rank}-${speaker.name}`}>
                          <TableCell>{speaker.rank}</TableCell>
                          <TableCell>{speaker.name}</TableCell>
                          <TableCell>{speaker.awards}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              </>
            ) : null}

            {tournament.participationRequirements && (
              <>
                <Divider />
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 1 }}>参赛要求</Typography>
                  <Typography variant="body1" sx={{ whiteSpace: 'pre-wrap' }}>{tournament.participationRequirements}</Typography>
            </Box>
              </>
            )}

            {tournament.contact && (
              <>
                <Divider />
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 1 }}>联系方式</Typography>
                  <Typography variant="body1">{tournament.contact}</Typography>
            </Box>
              </>
            )}

          </Stack>
        </TabPanel>

        <TabPanel value={tabValue} index={1}>
          <TournamentParticipants registrations={registrations} members={teamMembers} individual={tournament.playersPerTeam === 1} />
        </TabPanel>

        <TabPanel value={tabValue} index={2}>
          <Typography variant="h5" sx={{ mb: 2 }}>评审阵容</Typography>
          {judges.length === 0 ? <Typography color="text.secondary">评委名单待公布</Typography> : <Grid container spacing={2}>
            {judges.map(judge => <Grid item xs={12} sm={6} md={4} key={judge.id}>
              <Paper variant="outlined" sx={{ p: 2.5 }}><Typography variant="subtitle2">{judge.fullName}</Typography><Typography variant="caption" color="text.secondary">{judge.judgeTypes?.join(' · ') || '赛事评委'}</Typography></Paper>
            </Grid>)}
          </Grid>}
        </TabPanel>

        {/* Tab 3: Matches */}
        <TabPanel value={tabValue} index={3}>
          <Typography variant="h4" sx={{ fontWeight: 600, mb: 2, textAlign: 'left' }}>
            比赛对阵
          </Typography>

          {matches.length === 0 ? (
            <Typography color="text.secondary">暂未排出对阵</Typography>
          ) : (
            <>
              <CircuitDiagram
                matches={matches}
                teamName={teamName}
                onMatchClick={(match) => setDialogMatchId(match.id)}
              />
              <Dialog
                open={Boolean(dialogMatch)}
                onClose={() => setDialogMatchId(null)}
                maxWidth="sm"
                fullWidth
              >
                <DialogTitle sx={{ fontWeight: 700 }}>
                  {dialogMatch?.sourceMatchCode ? `${dialogMatch.sourceMatchCode} ｜ ` : ''}场次详情
                </DialogTitle>
                <DialogContent>
                  {dialogMatch && (
                    <MatchDetailPanel
                      match={dialogMatch}
                      tournamentId={id || ''}
                      sideAMembers={teamMembers.filter((member) => member.registrationId === dialogMatch.sideAId)}
                      sideBMembers={teamMembers.filter((member) => member.registrationId === dialogMatch.sideBId)}
                      judges={judges.filter((judge) => dialogMatch.judgeIds?.includes(judge.id) || dialogMatch.chairmanId === judge.id)}
                      sideATeamName={teamName(dialogMatch.sideAId)}
                      sideBTeamName={teamName(dialogMatch.sideBId)}
                    />
                  )}
                </DialogContent>
                <DialogActions>
                  <Button onClick={() => setDialogMatchId(null)}>关闭</Button>
                </DialogActions>
              </Dialog>
            </>
          )}
        </TabPanel>
      </Paper>
    </Container>
  );
};

export default TournamentDetail;
