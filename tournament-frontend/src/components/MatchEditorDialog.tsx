import MatchRoomSetup from './MatchRoomSetup';
import { useEffect, useState } from 'react';
import {
  Alert, Autocomplete, Button, CircularProgress, Dialog, DialogActions,
  DialogContent, DialogTitle, Grid, MenuItem, Stack, TextField, Typography,
} from '@mui/material';
import { getMatchById, updateMatch, type Match } from '../services/matchService';
import { listRegistrationsByTournament, type Registration } from '../services/registrationService';
import { getTournamentTeamMembers, teamMemberRoleLabel, type TeamMember } from '../services/teamMemberService';
import { listJudges, type Judge } from '../services/judgeService';
import { getTournamentById, type Tournament } from '../services/tournamentService';
import pb from '../services/pocketbase';

interface MatchEditorDialogProps {
  matchId: string | null;
  onClose: () => void;
  onSaved: (match: Match) => void;
}

const textFields: Array<[keyof Match, string]> = [
  ['sourceMatchCode', '场次编号'], ['round', '轮次'], ['topicId', '辩题'],
  ['room', '房间 / 会议链接'], ['meetingNumber', '会议号'], ['scheduledAt', '比赛时间'],
  ['preparationTime', '备赛时段'], ['matchTime', '正赛时段'], ['hostName', '主控'],
  ['voteResult', '票型'], ['bestDebater', '最佳辩手'], ['recordingUrl', '录制链接'],
  ['sourceJudgeText', '原表评委说明'],
];

export default function MatchEditorDialog({ matchId, onClose, onSaved }: MatchEditorDialogProps) {
  const [original, setOriginal] = useState<Match | null>(null);
  const [draft, setDraft] = useState<Match | null>(null);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [judges, setJudges] = useState<Judge[]>([]);
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [roomSetup, setRoomSetup] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!matchId) return;
    setDraft(null);
    setOriginal(null);
    setError('');
    setLoading(true);
    (async () => {
      try {
        const match = await getMatchById(matchId);
        if (!match) throw new Error('未找到这场对阵，请刷新后重试');
        const [teams, roster, judgeList, event] = await Promise.all([
          listRegistrationsByTournament(match.tournamentId),
          getTournamentTeamMembers(match.tournamentId), listJudges(match.tournamentId), getTournamentById(match.tournamentId),
        ]);
        if (cancelled) return;
        setOriginal(match);
        setDraft({ ...match, judgeIds: [...match.judgeIds],
          sideACompetingMembers: [...(match.sideACompetingMembers || [])],
          sideBCompetingMembers: [...(match.sideBCompetingMembers || [])] });
        setRegistrations(teams);
        setMembers(roster);
        setJudges(judgeList);
        setTournament(event);
      } catch (failure) {
        if (!cancelled) setError(failure instanceof Error ? failure.message : '加载对阵失败');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [matchId]);

  const players = Math.max(1, tournament?.playersPerTeam || 4);
  const setField = <K extends keyof Match>(field: K, value: Match[K]) => {
    setDraft((current) => current ? { ...current, [field]: value } : current);
  };

  const save = async () => {
    if (!draft || !original) return;
    setSaving(true);
    setError('');
    try {
      if (!draft.round.trim()) throw new Error('请填写轮次');
      if (!draft.sideAId) throw new Error('请选择正方队伍');
      if (draft.sideAId === draft.sideBId) throw new Error('正反方不能选择同一支队伍');
      for (const side of ['A', 'B'] as const) {
        const teamField = side === 'A' ? 'sideAId' : 'sideBId';
        const rosterField = side === 'A' ? 'sideACompetingMembers' : 'sideBCompetingMembers';
        if (draft[teamField] && draft[teamField] !== original[teamField] &&
            !registrations.some((team) => team.id === draft[teamField] && team.status === 'approved')) {
          throw new Error('只能选择已审核通过的队伍');
        }
        if (JSON.stringify(draft[rosterField]) !== JSON.stringify(original[rosterField] || [])) {
          const selected = (draft[rosterField] || []).filter(Boolean);
          if (selected.length > players || new Set(selected).size !== selected.length) {
            throw new Error(`每队最多 ${players} 名上场队员，同一队员不能重复上场`);
          }
          if (selected.some((id) => !members.some((member) =>
            member.id === id && member.registrationId === draft[teamField] && member.isCompeting !== false))) {
            throw new Error('上场队员必须属于所选队伍，并已设置为参赛');
          }
        }
      }
      if (draft.sideAId !== original.sideAId || draft.sideBId !== original.sideBId) {
        // Do not treat an unsuccessful score lookup as permission to change teams.
        const scores = await pb.collection('judge_scores').getList(1, 1, {
          filter: pb.filter('matchId = {:id}', { id: draft.id }),
        });
        if (scores.items.length) throw new Error('本场已有评分，不能再更换参赛队伍');
      }
      const updates: Partial<Match> = {};
      for (const key of [...textFields.map(([field]) => field), 'sideAId', 'sideBId', 'judgeIds',
        'chairmanId', 'sideACompetingMembers', 'sideBCompetingMembers', 'result', 'rulingReason'] as Array<keyof Match>) {
        if (JSON.stringify(draft[key]) !== JSON.stringify(original[key])) {
          Object.assign(updates, { [key]: draft[key] });
        }
      }
      if (Object.keys(updates).length) await updateMatch(draft.id, updates);
      onSaved(draft);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '保存失败，请重试');
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={Boolean(matchId)} onClose={() => { if (!saving) onClose(); }} maxWidth="lg" fullWidth>
      <DialogTitle>对阵详情 — {draft?.sourceMatchCode || draft?.round || '加载中'}</DialogTitle>
      {roomSetup && matchId && <MatchRoomSetup matchId={matchId} onClose={() => setRoomSetup(false)} />}
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {loading && <CircularProgress size={28} aria-label="加载对阵" />}
        {draft && !loading && (
          <Stack spacing={3} component="fieldset" disabled={saving} sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>
            <Button variant="outlined" onClick={() => setRoomSetup(true)}>配置 AI 主席 / 比赛房间与短码</Button>
            <Grid container spacing={2}>
              {textFields.map(([field, label]) => (
                <Grid item xs={12} sm={6} key={field}>
                  <TextField fullWidth size="small" label={label} value={draft[field] || ''} disabled={field === 'round' && Boolean(draft.bracketType)}
                    onChange={(event) => setField(field, event.target.value)} />
                </Grid>
              ))}
            </Grid>
            <Grid container spacing={2}>
              {(['A', 'B'] as const).map((side) => {
                const teamField = side === 'A' ? 'sideAId' : 'sideBId';
                const rosterField = side === 'A' ? 'sideACompetingMembers' : 'sideBCompetingMembers';
                const label = side === 'A' ? '正方' : '反方';
                const teamOptions = registrations.filter((team) => team.status === 'approved' || team.id === original?.[teamField]);
                const teamMembers = members.filter((member) => member.registrationId === draft[teamField] && member.isCompeting !== false);
                const roster = draft[rosterField] || [];
                return (
                  <Grid item xs={12} sm={6} key={side}>
                    <Stack spacing={1.5}>
                      <TextField select fullWidth size="small" label={`${label}队伍`} value={draft[teamField]}
                        onChange={(event) => setDraft((current) => current ? {
                          ...current, [teamField]: event.target.value, [rosterField]: [],
                        } : current)}>
                        <MenuItem value="">{side === 'B' ? '轮空 / 待定' : '请选择'}</MenuItem>
                        {draft[teamField] && !teamOptions.some((team) => team.id === draft[teamField]) &&
                          <MenuItem value={draft[teamField]}>{draft[teamField]}（原队伍）</MenuItem>}
                        {teamOptions.map((team) => <MenuItem key={team.id} value={team.id}>{team.teamName}</MenuItem>)}
                      </TextField>
                      <Typography variant="subtitle2">{label}本场上场名单</Typography>
                      {Array.from({ length: Math.max(players, roster.length) }, (_, index) => (
                        <TextField select fullWidth size="small" key={index} label={`${label}第${index + 1}辩`}
                          value={roster[index] || ''} disabled={!draft[teamField]}
                          onChange={(event) => {
                            const next = [...roster]; next[index] = event.target.value;
                            while (next.length && !next[next.length - 1]) next.pop();
                            setField(rosterField, next);
                          }}>
                          <MenuItem value="">待定</MenuItem>
                          {roster[index] && !teamMembers.some((member) => member.id === roster[index]) &&
                            <MenuItem value={roster[index]}>{members.find((member) => member.id === roster[index])?.name || roster[index]}（原名单）</MenuItem>}
                          {teamMembers.map((member) => <MenuItem key={member.id} value={member.id}>
                            {member.name} · {teamMemberRoleLabel(member)}
                          </MenuItem>)}
                        </TextField>
                      ))}
                    </Stack>
                  </Grid>
                );
              })}
            </Grid>
            <Autocomplete multiple options={judges} getOptionDisabled={judge => ['pending','rejected'].includes(judge.status || '') || judge.id === draft.chairmanId || !!(judge.judgeTypes?.includes('随队评委') && judge.teamId && [draft.sideAId,draft.sideBId].includes(judge.teamId))}
              getOptionLabel={(judge) => judge.fullName + (judge.judgeTypes?.includes('随队评委') ? ' · 随评' : judge.judgeTypes?.includes('外聘评委') ? ' · 外聘' : '')}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              value={draft.judgeIds.map((id) => judges.find((judge) => judge.id === id) || { id, fullName: id } as Judge)}
              onChange={(_, value) => setField('judgeIds', value.map((judge) => judge.id))}
              renderInput={(params) => <TextField {...params} label={`投票评委（已选 ${draft.judgeIds.length} 位）`} />} />
            <TextField select label="主席" value={draft.chairmanId || ''}
              onChange={(event) => setField('chairmanId', event.target.value)}>
              <MenuItem value="">待分配</MenuItem>
              {draft.chairmanId && !judges.some((judge) => judge.id === draft.chairmanId) &&
                <MenuItem value={draft.chairmanId}>{draft.chairmanId}（原主席）</MenuItem>}
              {judges.map((judge) => <MenuItem key={judge.id} value={judge.id} disabled={['pending','rejected'].includes(judge.status || '') || draft.judgeIds.includes(judge.id) || Boolean(judge.teamId && [draft.sideAId, draft.sideBId].includes(judge.teamId))}>{judge.fullName}</MenuItem>)}
            </TextField>
            {original?.result === '平局' && ['正方胜','反方胜'].includes(draft.result || '') && <TextField required label="平票裁定依据" value={draft.rulingReason || ''} onChange={e => setField('rulingReason', e.target.value)} />}
            <TextField select label="结果" value={draft.result || ''} onChange={(event) => setField('result', event.target.value)}>
              <MenuItem value="">待比赛</MenuItem>
              {draft.result && !['正方胜', '反方胜', '平局', '轮空晋级'].includes(draft.result) &&
                <MenuItem value={draft.result}>{draft.result}</MenuItem>}
              {['正方胜', '反方胜', '平局', '轮空晋级'].map((result) => <MenuItem key={result} value={result}>{result}</MenuItem>)}
            </TextField>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>取消</Button>
        <Button variant="contained" onClick={save} disabled={saving || loading || !draft}>{saving ? '保存中…' : '保存'}</Button>
      </DialogActions>
    </Dialog>
  );
}
