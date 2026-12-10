import BracketBoard from '../components/BracketBoard';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Container,
  Typography,
  Paper,
  Box,
  Grid,
  Card,
  CardContent,
  TextField,
  Button,
  Stack,
  Chip,
  Select,
  MenuItem,
} from '@mui/material';
import { useParams } from 'react-router-dom';
import { listMatchesByTournament, deleteMatch, createMatch, type Match } from '../services/matchService';
import { listRegistrationsByTournament, type Registration } from '../services/registrationService';
import { getTournamentTeamMembers, teamMemberRoleLabel, type TeamMember } from '../services/teamMemberService';
import { listJudges, type Judge } from '../services/judgeService';
import { Autocomplete } from '@mui/material';
import { getTournamentById, type Tournament } from '../services/tournamentService';
import { listScoresByMatch } from '../services/scoreService';
import MatchEditorDialog from '../components/MatchEditorDialog';

interface ManageMatchesProps {
  tournamentId?: string;
  createOnly?: boolean;
  onMatchesChanged?: () => void;
}

const ManageMatches: React.FC<ManageMatchesProps> = ({ tournamentId, onMatchesChanged, createOnly = false }) => {
  const { id: routeId } = useParams<{ id: string }>();
  const id = tournamentId || routeId;
  const [editingMatchId, setEditingMatchId] = useState<string | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [judges, setJudges] = useState<Judge[]>([]);
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [selectedSideA, setSelectedSideA] = useState<Registration | null>(null);
  const [selectedSideB, setSelectedSideB] = useState<Registration | null>(null);
  const [sideACompetingMembers, setSideACompetingMembers] = useState<Record<number, string>>({});
  const [sideBCompetingMembers, setSideBCompetingMembers] = useState<Record<number, string>>({});
  const [selectedJudges, setSelectedJudges] = useState<Judge[]>([]);
  const [selectedChairman, setSelectedChairman] = useState<Judge | null>(null);
  const [regSearch, setRegSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // simple form for new match
  const [newMatch, setNewMatch] = useState<Partial<Match>>({
    round: '',
    room: '',
    sideAId: '',
    sideBId: '',
    judgeIds: [],
    chairmanId: '',
    hostName: '',
    topicId: '',
    scheduledAt: '',
    sourceMatchCode: '',
    preparationTime: '',
    matchTime: '',
    meetingNumber: '',
    voteResult: '',
    bestDebater: '',
    recordingUrl: '',
    sourceJudgeText: '',
  });

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!id) return;
      try {
        setLoading(true);
        const [mList, regList, memberList, judgeList, tournamentRecord] = await Promise.all([
          listMatchesByTournament(id),
          listRegistrationsByTournament(id),
          getTournamentTeamMembers(id),
          listJudges(id),
          getTournamentById(id),
        ]);
        if (cancelled) return;
        setMatches(mList);
        setJudges(judgeList);
        setTournament(tournamentRecord);

        // Only approved registrations can be scheduled into a match.
        setRegistrations(regList.filter(registration => registration.status === 'approved'));
        setTeamMembers(memberList);
      } catch (err) {
        if (!cancelled) setError((err as Error).message || '加载对阵失败');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [id]);

  const handleDelete = async (matchId: string) => {
    if (!window.confirm('确认删除该对阵？')) return;
    try {
      if ((await listScoresByMatch(matchId)).length > 0) {
        alert('本场已有评分，不能删除对阵记录');
        return;
      }
      await deleteMatch(matchId);
      setMatches((prev) => prev.filter((m) => m.id !== matchId));
      onMatchesChanged?.();
    } catch (err) {
      console.error(err);
      alert('删除失败，请重试');
    }
  };

  const handleCreate = async () => {
    if (!id) return;
    if (!newMatch.sideAId || !newMatch.sideBId) {
      alert('请填写正反方队伍');
      return;
    }
    if (newMatch.sideAId === newMatch.sideBId) {
      alert('正反方不能选择同一支队伍');
      return;
    }
    const sideASelected = Object.values(sideACompetingMembers).filter(name => name);
    const sideBSelected = Object.values(sideBCompetingMembers).filter(name => name);
    const requiredPlayers = Math.max(1, tournament?.playersPerTeam || 4);
    if (sideASelected.length !== requiredPlayers || sideBSelected.length !== requiredPlayers) {
      alert(`每个队伍必须选择 ${requiredPlayers} 名上场队员`);
      return;
    }
    if (new Set(sideASelected).size !== sideASelected.length || new Set(sideBSelected).size !== sideBSelected.length) {
      alert('同一名队员不能在同一场重复上场');
      return;
    }
    try {
      const payload: Omit<Match, 'id' | 'createdAt' | 'updatedAt'> = {
        tournamentId: id,
        round: newMatch.round?.trim() || '第1轮',
        room: newMatch.room || '',
        sideAId: newMatch.sideAId || '',
        sideBId: newMatch.sideBId || '',
        judgeIds: newMatch.judgeIds || [],
        chairmanId: newMatch.chairmanId || '',
        hostName: newMatch.hostName || '',
        topicId: newMatch.topicId || '',
        scheduledAt: newMatch.scheduledAt || '',
        sourceMatchCode: newMatch.sourceMatchCode || '',
        preparationTime: newMatch.preparationTime || '',
        matchTime: newMatch.matchTime || '',
        meetingNumber: newMatch.meetingNumber || '',
        voteResult: newMatch.voteResult || '',
        bestDebater: newMatch.bestDebater || '',
        recordingUrl: newMatch.recordingUrl || '',
        sourceJudgeText: newMatch.sourceJudgeText || '',
        result: '',
        status: 'scheduled',
        sideACompetingMembers: Object.values(sideACompetingMembers).filter(name => name),
        sideBCompetingMembers: Object.values(sideBCompetingMembers).filter(name => name),
      };
      const created = await createMatch(payload);
      setMatches((prev) => [...prev, created]);
      onMatchesChanged?.();
      setNewMatch({
        round: '',
        room: '',
        sideAId: '',
        sideBId: '',
        judgeIds: [],
        chairmanId: '',
        hostName: '',
        topicId: '',
        scheduledAt: '',
        sourceMatchCode: '',
        preparationTime: '',
        matchTime: '',
        meetingNumber: '',
        voteResult: '',
        bestDebater: '',
        recordingUrl: '',
        sourceJudgeText: '',
      });
      setSelectedSideA(null);
      setSelectedSideB(null);
      setSideACompetingMembers({});
      setSideBCompetingMembers({});
      setSelectedJudges([]);
      setSelectedChairman(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : '创建失败，请检查字段');
      console.error(err);
    }
  };

  const regMap = useMemo(
    () =>
      registrations.reduce<Record<string, string>>((acc, r) => {
        acc[r.id] = r.teamName || r.id;
        return acc;
      }, {}),
    [registrations]
  );

  const judgeMap = useMemo(
    () =>
      judges.reduce<Record<string, string>>((acc, j) => {
        acc[j.id] = `${j.fullName} (${j.judgeTypes?.[0] || '未分类'})`;
        return acc;
      }, {}),
    [judges]
  );

  const getJudgeNames = (judgeIds: string[]) => {
    return judgeIds.map(id => judgeMap[id] || id).join(', ');
  };

  const filteredRegistrations = useMemo(() => {
    const keyword = regSearch.trim().toLowerCase();
    if (!keyword) return registrations;
    return registrations.filter((r) => {
      const haystack = [
        r.teamName,
        r.participants?.join(' '),
        r.contact,
        r.wechatId,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(keyword);
    });
  }, [regSearch, registrations]);
  const requiredPlayers = Math.max(1, tournament?.playersPerTeam || 4);
  const speakerPositions = Array.from({ length: requiredPlayers }, (_, index) => index + 1);
  const speakerLabel = (position: number) => `第${position}辩`;

  if (loading) {
    return (
      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Typography>加载中...</Typography>
      </Container>
    );
  }

  if (error) {
    return (
      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Paper sx={{ p: 3 }}>
          <Typography color="error">{error}</Typography>
        </Paper>
      </Container>
    );
  }

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      {!createOnly && <Box sx={{ mb: 3 }}>
        <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
          对阵管理
        </Typography>
        <Typography variant="body2" color="text.secondary">
          编辑对阵、裁判、主席、主控、上场名单、时间与结果。评分维度在赛事配置中设置。
        </Typography>
        <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: 'wrap' }}>
          <Chip label="报名队伍/队员已载入，可下方查看" size="small" />
          <Chip label="可直接粘贴报名ID填入对阵" size="small" color="primary" />
        </Stack>
      </Box>}

      <Paper sx={{ p: 3, mb: 3 }}>
        <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 2 }}>
          新增对阵
        </Typography>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
          <TextField
            label="轮次"
            value={newMatch.round || ''}
            onChange={(e) => setNewMatch((p) => ({ ...p, round: e.target.value }))}
          />
          <TextField
            label="场次编号"
            value={newMatch.sourceMatchCode || ''}
            onChange={(e) => setNewMatch((p) => ({ ...p, sourceMatchCode: e.target.value }))}
          />
          <TextField
            label="房间/会议链接"
            value={newMatch.room || ''}
            onChange={(e) => setNewMatch((p) => ({ ...p, room: e.target.value }))}
          />
        </Stack>
        <TextField
          label="辩题"
          value={newMatch.topicId || ''}
          onChange={(e) => setNewMatch((p) => ({ ...p, topicId: e.target.value }))}
          placeholder="输入比赛辩题..."
          fullWidth
          sx={{ mb: 2 }}
        />
        <TextField
          label="主控"
          value={newMatch.hostName || ''}
          onChange={(e) => setNewMatch((p) => ({ ...p, hostName: e.target.value }))}
          placeholder="输入本场主控姓名"
          fullWidth
          sx={{ mb: 2 }}
        />
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Grid item xs={12} sm={6} md={3}>
            <TextField fullWidth label="备赛时段" value={newMatch.preparationTime || ''}
              onChange={(e) => setNewMatch((p) => ({ ...p, preparationTime: e.target.value }))} />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <TextField fullWidth label="正赛时段" value={newMatch.matchTime || ''}
              onChange={(e) => setNewMatch((p) => ({ ...p, matchTime: e.target.value }))} />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <TextField fullWidth label="会议号" value={newMatch.meetingNumber || ''}
              onChange={(e) => setNewMatch((p) => ({ ...p, meetingNumber: e.target.value }))} />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <TextField fullWidth label="票型" value={newMatch.voteResult || ''}
              onChange={(e) => setNewMatch((p) => ({ ...p, voteResult: e.target.value }))} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth label="最佳辩手" value={newMatch.bestDebater || ''}
              onChange={(e) => setNewMatch((p) => ({ ...p, bestDebater: e.target.value }))} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth label="录制链接" value={newMatch.recordingUrl || ''}
              onChange={(e) => setNewMatch((p) => ({ ...p, recordingUrl: e.target.value }))} />
          </Grid>
          <Grid item xs={12}>
            <TextField fullWidth label="原表评委说明" value={newMatch.sourceJudgeText || ''}
              onChange={(e) => setNewMatch((p) => ({ ...p, sourceJudgeText: e.target.value }))} />
          </Grid>
        </Grid>
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Grid item xs={12} md={6}>
            <Autocomplete
              options={registrations}
              getOptionLabel={(option) => option.teamName}
              value={selectedSideA}
              onChange={(_, newValue) => {
                setSelectedSideA(newValue);
                setNewMatch((p) => ({ ...p, sideAId: newValue?.id || '' }));
                // Reset competing members when team changes
                setSideACompetingMembers({});
              }}
              renderInput={(params) => <TextField {...params} label="正方队伍" />}
            />
            {selectedSideA && (
              <Box sx={{ mt: 1 }}>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  选择本场上场名单（可从整队名单中选出本场选手）：
                </Typography>
                {speakerPositions.map(position => (
                  <Box key={position} sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                    <Typography variant="body2" sx={{ minWidth: 60, fontWeight: 'bold' }}>
                      {speakerLabel(position)}:
                    </Typography>
                    <Select
                      size="small"
                      value={sideACompetingMembers[position] || ''}
                      onChange={(e) => {
                        const selectedMemberId = e.target.value;
                        setSideACompetingMembers(prev => ({
                          ...prev,
                          [position]: selectedMemberId
                        }));
                      }}
                      sx={{ minWidth: 150, ml: 1 }}
                      displayEmpty
                    >
                      <MenuItem value="">
                        <em>选择队员</em>
                      </MenuItem>
                      {teamMembers
                        .filter(m => m.registrationId === selectedSideA.id && m.isCompeting !== false)
                        .map(member => (
                          <MenuItem key={member.id} value={member.id}>
                            {member.name} ({member.school || '未知学校'}) - {teamMemberRoleLabel(member)}
                          </MenuItem>
                        ))}
                    </Select>
                  </Box>
                ))}
              </Box>
            )}
          </Grid>
          <Grid item xs={12} md={6}>
            <Autocomplete
              options={registrations}
              getOptionLabel={(option) => option.teamName}
              value={selectedSideB}
              onChange={(_, newValue) => {
                setSelectedSideB(newValue);
                setNewMatch((p) => ({ ...p, sideBId: newValue?.id || '' }));
                // Reset competing members when team changes
                setSideBCompetingMembers({});
              }}
              renderInput={(params) => <TextField {...params} label="反方队伍" />}
            />
            {selectedSideB && (
              <Box sx={{ mt: 1 }}>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  选择本场上场名单（可从整队名单中选出本场选手）：
                </Typography>
                {speakerPositions.map(position => (
                  <Box key={position} sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                    <Typography variant="body2" sx={{ minWidth: 60, fontWeight: 'bold' }}>
                      {speakerLabel(position)}:
                    </Typography>
                    <Select
                      size="small"
                      value={sideBCompetingMembers[position] || ''}
                      onChange={(e) => {
                        const selectedMemberId = e.target.value;
                        setSideBCompetingMembers(prev => ({
                          ...prev,
                          [position]: selectedMemberId
                        }));
                      }}
                      sx={{ minWidth: 150, ml: 1 }}
                      displayEmpty
                    >
                      <MenuItem value="">
                        <em>选择队员</em>
                      </MenuItem>
                      {teamMembers
                        .filter(m => m.registrationId === selectedSideB.id && m.isCompeting !== false)
                        .map(member => (
                          <MenuItem key={member.id} value={member.id}>
                            {member.name} ({member.school || '未知学校'}) - {teamMemberRoleLabel(member)}
                          </MenuItem>
                        ))}
                    </Select>
                  </Box>
                ))}
              </Box>
            )}
          </Grid>
        </Grid>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
          <Autocomplete
            multiple
            options={judges}
            getOptionDisabled={judge => ['pending','rejected'].includes(judge.status || '') || Boolean(judge.teamId && [newMatch.sideAId, newMatch.sideBId].includes(judge.teamId)) || judge.id === selectedChairman?.id}
            getOptionLabel={(judge) => `${judge.fullName} (${judge.judgeTypes?.[0] || '未分类'})`}
            value={selectedJudges}
            onChange={(_, newValue) => {
              setSelectedJudges(newValue);
              setNewMatch((p) => ({ ...p, judgeIds: newValue.map(j => j.id) }));
            }}
            renderInput={(params) => (
              <TextField {...params} label="选择裁判" placeholder="选择比赛裁判..." />
            )}
            sx={{ minWidth: 300 }}
          />
          <Autocomplete
            options={judges}
            getOptionDisabled={judge => ['pending','rejected'].includes(judge.status || '') || Boolean(judge.teamId && [newMatch.sideAId, newMatch.sideBId].includes(judge.teamId)) || selectedJudges.some(j => j.id === judge.id)}
            getOptionLabel={(judge) => `${judge.fullName} (${judge.judgeTypes?.[0] || '未分类'})`}
            value={selectedChairman}
            onChange={(_, newValue) => {
              setSelectedChairman(newValue);
              setNewMatch((p) => ({ ...p, chairmanId: newValue?.id || '' }));
            }}
            renderInput={(params) => (
              <TextField {...params} label="选择主席" placeholder="选择比赛主席..." />
            )}
            sx={{ minWidth: 200 }}
          />
          <TextField
            label="比赛时间"
            value={newMatch.scheduledAt || ''}
            onChange={(e) => setNewMatch((p) => ({ ...p, scheduledAt: e.target.value }))}
            placeholder="2026-01-24T10:00:00Z"
            fullWidth
          />
        </Stack>
        <BracketBoard rounds={[{title: newMatch.round || '第1轮', games: [{
          a: regMap[newMatch.sideAId || ''] || '待选择正方', b: regMap[newMatch.sideBId || ''] || '待选择反方'
        }]}]} />
        <Button variant="contained" onClick={handleCreate}>
          创建对阵
        </Button>
      </Paper>

      {!createOnly && <>
      <Grid container spacing={2}>
        {matches.map((m, index) => (
          <Grid item xs={12} md={6} key={m.id}>
            <Card sx={{ borderRadius: 2, border: '1px solid #e0e0e0' }}>
              <CardContent>
                <Stack direction="row" spacing={1} sx={{ mb: 1 }}>
                  <Button size="small" variant="outlined" onClick={() => setEditingMatchId(m.id)}
                    aria-label={`编辑场次 ${m.sourceMatchCode || index + 1}`}>
                    {m.sourceMatchCode || index + 1}
                  </Button>
                  <Chip label={m.round || '未命名轮次'} color="primary" size="small" />

                  {m.room && <Chip label={m.room} size="small" />}
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  正方：{regMap[m.sideAId] || m.sideAId} ｜ 反方：{regMap[m.sideBId] || m.sideBId}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  裁判：{getJudgeNames(m.judgeIds || [])}
                </Typography>
                {m.topicId && (
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                    辩题：{m.topicId}
                  </Typography>
                )}
                <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                  <Button size="small" onClick={() => setEditingMatchId(m.id)}>详情 / 编辑</Button>
                  <Button size="small" variant="outlined" onClick={() => handleDelete(m.id)}>
                    删除
                  </Button>
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Paper sx={{ p: 3, mt: 4 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
              报名队伍 / 队员
            </Typography>
            <Typography variant="body2" color="text.secondary">
              用于确认 circuit、队伍成员，便于对阵分配。
            </Typography>
          </Box>
          <Box sx={{ flex: 1 }} />
          <TextField
            label="搜索队伍/队员/联系方式"
            value={regSearch}
            onChange={(e) => setRegSearch(e.target.value)}
            fullWidth
          />
        </Stack>

        {filteredRegistrations.length === 0 ? (
          <Typography color="text.secondary">暂无报名或未匹配搜索。</Typography>
        ) : (
          <Stack spacing={2}>
            {filteredRegistrations.map((reg) => (
              <Paper key={reg.id} variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems="center" sx={{ mb: 1 }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                    {reg.teamName}
                  </Typography>
                  <Chip label={`状态: ${reg.status}`} size="small" />
                  <Chip label={`支付: ${reg.paymentStatus}`} size="small" />
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                  队员（{reg.participants?.length || 0}）：{reg.participants?.join('，') || '未填写'}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  联系：{reg.contact || '无'} ｜ 微信：{reg.wechatId || '无'}
                </Typography>
              </Paper>
            ))}
          </Stack>
        )}
      </Paper>
      <MatchEditorDialog matchId={editingMatchId} onClose={() => setEditingMatchId(null)}
        onSaved={(updated) => {
          setMatches((previous) => previous.map((match) => match.id === updated.id ? updated : match));
          onMatchesChanged?.();
        }} />
      </>}
    </Container>
  );
};

export default ManageMatches;
