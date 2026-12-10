import ApplicationFiles from '../components/ApplicationFiles';
import ResultArchiveManager from '../components/ResultArchiveManager';
import useMatchRoomStatuses from '../hooks/useMatchRoomStatuses';
import MatchLiveStatus from '../components/MatchLiveStatus';
import BracketBoard, { eliminationPreview } from '../components/BracketBoard';
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  FormControlLabel,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import {
  Dashboard as DashboardIcon,
  Groups as TeamsIcon,
  Gavel as JudgeIcon,
  Settings as SettingsIcon,
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  ContentCopy as CopyIcon,
  OpenInNew as OpenIcon,
  Refresh as RefreshIcon,
  Search as SearchIcon,
  SportsMma as MatchIcon,
  Assessment as ScoreIcon,
} from '@mui/icons-material';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { getTournaments, type Tournament } from '../services/tournamentService';
import { listAllRegistrations, listRegistrationsByTournament, updateRegistrationPayment, updateRegistrationStatus, updateRegistration, deleteRegistration, type Registration, type RegistrationStatus, type PaymentStatus } from '../services/registrationService';
import { judgesForTournament, listJudges, updateJudgeTypes, createJudge, type Judge, type JudgeType } from '../services/judgeService';
import {
  getFormConfig,
  getRegistrationFormDisplayFields,
  type FormConfig,
  type MemberInfoField,
  type FormField,
} from '../services/formConfigService';
import { getCircuit, generateBracket, advanceEliminationRound, type Circuit } from '../services/circuitService';
import { getTeamMembers, getTournamentTeamMembers, updateTeamMember, createTeamMember, hasTeamMemberRole, teamMemberRoleLabel, type TeamMember } from '../services/teamMemberService';
import pb from '../services/pocketbase';
import { hasAdminAccess } from '../services/accessService';
import CreateTournament from './CreateTournament';
import { listMatchesByTournament } from '../services/matchService';
import MatchEditorDialog from '../components/MatchEditorDialog';
import ManageMatches from './ManageMatches';

/* ─── WeChat-style color tokens ─── */
const WX = {
  green: '#07C160',
  greenLight: '#edf9f2',
  greenDark: '#06AD56',
  bg: '#f3f4f6',
  sidebar: '#FFFFFF',
  sidebarHover: '#f7f7f7',
  sidebarActive: '#07C160',
  white: '#FFFFFF',
  border: '#e6e8eb',
  textPrimary: '#191919',
  textSecondary: '#8c8c8c',
  danger: '#FA5151',
  warning: '#FF9800',
};

const PANEL_SX = { borderRadius: 0, border: 'none', boxShadow: 'none', bgcolor: '#FFFFFF' } as const;

type Section = 'overview' | 'teams' | 'judges' | 'matches' | 'scoring' | 'forms' | 'create' | 'archives';

const sidebarItems: { key: Section; label: string; icon: React.ReactNode }[] = [
  { key: 'archives', label: '往期赛果管理', icon: <ScoreIcon /> },
  { key: 'forms', label: '1 报名表单 CRM', icon: <SettingsIcon /> },
  { key: 'teams', label: '2 报名审核', icon: <TeamsIcon /> },
  { key: 'judges', label: '3 评委库', icon: <JudgeIcon /> },
  { key: 'matches', label: '4 场次 / 上场名单', icon: <MatchIcon /> },
  { key: 'scoring', label: '5 评分 / 结果', icon: <ScoreIcon /> },
  { key: 'overview', label: '数据总览', icon: <DashboardIcon /> },
];

/* ═══════════════════════════════════════════════════════════════════════════ */
const AdminDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { id: routeEventId } = useParams<{ id: string }>();
  const location = useLocation();
  const [section, setSection] = useState<Section>(routeEventId || location.pathname === '/registration-management' ? 'teams' : 'forms');
  useEffect(() => {
    if (routeEventId) { setTournamentId(routeEventId); setSection('teams'); }
  }, [routeEventId]);
  const [, setAuthRevision] = useState(0);
  const isAdmin = hasAdminAccess();

  /* ─── Data state ─── */
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [tournamentId, setTournamentId] = useState(routeEventId || '');
  const selectedTournament = React.useRef(tournamentId);
  selectedTournament.current = tournamentId;
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [allRegistrations, setAllRegistrations] = useState<Registration[]>([]);
  const [judges, setJudges] = useState<Judge[]>([]);
  const [formConfig, setFormConfig] = useState<FormConfig | null>(null);
  const [bracketFormat, setBracketFormat] = useState<Circuit['bracketType']>('single_elimination');
  const [bracketBusy, setBracketBusy] = useState(false);
  const [circuit, setCircuit] = useState<Circuit | null>(null);
  const { statuses: roomStatuses, connected: roomStatusConnected } = useMatchRoomStatuses(circuit?.rounds.flatMap(r => r.matches.map(m => m.id)) || []);
  const [tournamentMembers, setTournamentMembers] = useState<TeamMember[]>([]);

  /* ─── UI state ─── */
  const [regSearch, setRegSearch] = useState('');
  const [loadingTeams, setLoadingTeams] = useState(false);
  const [loadingJudges, setLoadingJudges] = useState(false);
  const [savingJudgeId, setSavingJudgeId] = useState<string | null>(null);

  /* ─── Dialog state ─── */
  const [teamDetailDialog, setTeamDetailDialog] = useState(false);
  const [addMemberDialog, setAddMemberDialog] = useState(false);
  const [judgeDialog, setJudgeDialog] = useState(false);
  const [addJudgeDialog, setAddJudgeDialog] = useState(false);
  const [formConfigDialog, setFormConfigDialog] = useState(false);
  const [experienceDialog, setExperienceDialog] = useState(false);
  const [editingMatchId, setEditingMatchId] = useState<string | null>(null);
  const [advancedMatchesOpen, setAdvancedMatchesOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState(false);

  /* ─── Selected items ─── */
  const [selectedTeam, setSelectedTeam] = useState<Registration | null>(null);
  const [selectedTeamMembers, setSelectedTeamMembers] = useState<TeamMember[]>([]);
  const [selectedMember, setSelectedMember] = useState<TeamMember | null>(null);
  const [selectedJudge, setSelectedJudge] = useState<Judge | null>(null);
  const [newMember, setNewMember] = useState({ name: '', role: 'member' as TeamMember['role'], isCompeting: true, school: '', year: '', contact: '', experience: '' });
  const [newJudge, setNewJudge] = useState({ fullName: '', experience: '', phone: '', wechatId: '', judgeTypes: [] as JudgeType[], teamId: '' });

  /* ═══════════════════ Data loaders ═══════════════════ */
  const loadTournaments = useCallback(async () => {
    try {
      const data = await getTournaments();
      setTournaments(data);
      if (data.length) setTournamentId(current => current || data[0].id);
    } catch (e) { console.error('Load tournaments failed', e); }
  }, []);

  const loadAllRegistrations = useCallback(async () => {
    try { setAllRegistrations(await listAllRegistrations()); }
    catch (e) { console.error('Load all registrations failed', e); }
  }, []);

  const loadRegistrations = useCallback(async (tid: string) => {
    if (!tid) return;
    setLoadingTeams(true);
    try {
      // Always load team members for the tournament (for 随评 display etc.)
      const members = await getTournamentTeamMembers(tid);
      if (selectedTournament.current !== tid) return;
      setTournamentMembers(members);

      const direct = await listRegistrationsByTournament(tid);
      if (selectedTournament.current !== tid) return;
      if (direct.length > 0) { setRegistrations(direct); return; }
      const fromAll = allRegistrations.filter((r) => r.tournamentId === tid);
      if (fromAll.length > 0) { setRegistrations(fromAll); return; }
      setRegistrations([]);
    } catch (e) { console.error('Load registrations failed', e); }
    finally { if (selectedTournament.current === tid) setLoadingTeams(false); }
  }, [allRegistrations]);

  const loadJudges = useCallback(async () => {
    setLoadingJudges(true);
    try { setJudges(await listJudges()); }
    catch (e) { console.error('Load judges failed', e); }
    finally { setLoadingJudges(false); }
  }, []);

  const loadFormConfig_ = async (tid: string) => {
    try { const next = await getFormConfig(tid); if (selectedTournament.current === tid) setFormConfig(next); }
    catch (e) { console.error('Load form config failed', e); if (selectedTournament.current === tid) setFormConfig(null); }
  };

  const loadCircuit_ = async (tid: string) => {
    try { const next = await getCircuit(tid); if (selectedTournament.current === tid) setCircuit(next); }
    catch (e) { console.error('Load circuit failed', e); if (selectedTournament.current === tid) setCircuit(null); }
  };

  useEffect(() => pb.authStore.onChange(() => setAuthRevision((value) => value + 1)), []);
  useEffect(() => {
    if (!isAdmin) return;
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    pb.collection('judges').subscribe('*', () => { if (!disposed) void loadJudges(); })
      .then((stop) => { if (disposed) stop(); else unsubscribe = stop; })
      .catch((error) => console.error('评委库实时更新连接失败', error));
    return () => { disposed = true; unsubscribe?.(); };
  }, [isAdmin, loadJudges]);
  useEffect(() => {
    if (isAdmin) { loadTournaments(); loadAllRegistrations(); loadJudges(); }
  }, [isAdmin, loadTournaments, loadAllRegistrations, loadJudges]);
  useEffect(() => {
    if (isAdmin && tournamentId) { loadRegistrations(tournamentId); loadFormConfig_(tournamentId); loadCircuit_(tournamentId); }
  }, [isAdmin, tournamentId, loadRegistrations]);
  useEffect(() => {
    if (!tournamentId || registrations.length > 0 || allRegistrations.length === 0) return;
    const fromAll = allRegistrations.filter((r) => r.tournamentId === tournamentId);
    if (fromAll.length > 0) setRegistrations(fromAll);
  }, [allRegistrations, registrations.length, tournamentId]);

  useEffect(() => {
    if (!isAdmin || !tournamentId) return;
    let disposed = false;
    let revision = 0;
    const stops: Array<() => void> = [];
    const refresh = async () => {
      const request = ++revision;
      try {
        const next = await getCircuit(tournamentId);
        if (!disposed && request === revision) setCircuit(next);
      } catch (error) { console.error('对阵更新失败', error); }
    };
    for (const name of ['matches', 'judge_scores']) {
      pb.collection(name).subscribe('*', () => void refresh())
        .then(stop => { if (disposed) stop(); else stops.push(stop); })
        .catch(error => console.error('对阵实时连接失败', error));
    }
    const interval = window.setInterval(() => void refresh(), 15000);
    return () => { disposed = true; stops.forEach(stop => stop()); window.clearInterval(interval); };
  }, [isAdmin, tournamentId]);

  /* ═══════════════════ Computed ═══════════════════ */
  const currentTournament = useMemo(() => tournaments.find(t => t.id === tournamentId), [tournamentId, tournaments]);

  const filteredRegs = useMemo(() => {
    if (!regSearch.trim()) return registrations;
    const kw = regSearch.toLowerCase();
    return registrations.filter(r =>
      [r.teamName, r.participants?.join(' '), r.contact, r.wechatId]
        .filter(Boolean).join(' ').toLowerCase().includes(kw)
    );
  }, [regSearch, registrations]);

  const teamStats = useMemo(() => ({
    total: registrations.length,
    approved: registrations.filter(r => r.status === 'approved').length,
    pending: registrations.filter(r => r.status === 'pending').length,
  }), [registrations]);
  const approvedBracketTeams = useMemo(
    () => registrations.filter((registration) => registration.status === 'approved' && registration.tournamentId === tournamentId),
    [registrations, tournamentId]
  );

  /** Quick lookup: registrationId → team members */
  const membersByReg = useMemo(() => {
    const map = new Map<string, TeamMember[]>();
    tournamentMembers.forEach(m => {
      const arr = map.get(m.registrationId) || [];
      arr.push(m);
      map.set(m.registrationId, arr);
    });
    return map;
  }, [tournamentMembers]);

  const crmStats = useMemo(() => ({
    total: allRegistrations.length,
    paid: allRegistrations.filter(r => r.paymentStatus === 'paid').length,
    pending: allRegistrations.filter(r => r.status === 'pending').length,
  }), [allRegistrations]);

  const tournamentJudges = useMemo(() => judgesForTournament(judges, tournamentId), [judges, tournamentId]);

  const judgeGroups = useMemo(() => ({
    team: tournamentJudges.filter(j => j.judgeTypes?.includes('随队评委')),
    external: tournamentJudges.filter(j => j.judgeTypes?.includes('外聘评委')),
    unclassified: tournamentJudges.filter(j => !j.judgeTypes?.includes('随队评委') && !j.judgeTypes?.includes('外聘评委')),
  }), [tournamentJudges]);

  /* ═══════════════════ Handlers ═══════════════════ */
  /** Parse team members from registration's notes __form_detail__ JSON. */
  const parseMembersFromNotes = (reg: Registration): TeamMember[] => {
    if (!reg.notes) return [];
    const detailMatch = reg.notes.match(/__form_detail__\s*([\s\S]*)/);
    if (!detailMatch) return [];
    try {
      const detail = JSON.parse(detailMatch[1]) as {
        leaderCompeting?: boolean;
        members?: Array<{
          member_name?: string;
          name?: string;
          member_school?: string;
          school?: string;
          member_year?: string;
          year?: string;
          member_phone?: string;
          member_wechat?: string;
          contact?: string;
          experience?: string;
        }>;
      };
      const members = Array.isArray(detail.members) ? detail.members : [];
      return members.map((m, idx: number) => ({
        id: `notes_${reg.id}_${idx}`,
        registrationId: reg.id,
        tournamentId: reg.tournamentId,
        teamName: reg.teamName,
        name: m.member_name || m.name || '',
        role: (idx === 0 ? 'leader' : 'member') as TeamMember['role'],
        school: m.member_school || m.school || '',
        year: m.member_year || m.year || '',
        contact: m.member_phone || m.member_wechat || m.contact || '',
        experience: m.experience || '',
        isCompeting: idx === 0 ? detail.leaderCompeting !== false : true,
        createdAt: reg.createdAt,
        updatedAt: reg.updatedAt,
      }));
    } catch {
      return [];
    }
  };

  const handleViewTeamDetails = async (reg: Registration) => {
    setSelectedTeam(reg);
    setEditingTeam(false);
    try {
      // 1. Try PB team_members collection
      let members = await getTeamMembers(reg.id);

      // 2. Fallback: check pre-loaded tournamentMembers
      if (members.length === 0) {
        members = tournamentMembers.filter(m => m.registrationId === reg.id);
      }

      // 3. Final fallback: parse from registration notes field
      if (members.length === 0) {
        members = parseMembersFromNotes(reg);
      }

      setSelectedTeamMembers(members);
      setTeamDetailDialog(true);
    } catch (e) { console.error('Load team details failed', e); }
  };

  const handleUpdateTeamMember = async (memberId: string, updates: Partial<TeamMember>) => {
    try {
      const updated = await updateTeamMember(memberId, updates);
      setSelectedTeamMembers(prev => prev.map(m => m.id === memberId ? updated : m));
      setTournamentMembers(prev => prev.map(m => m.id === memberId ? updated : m));
      await loadJudges();
    } catch (e) { console.error('Update member failed', e); alert('更新失败'); }
  };

  const syncJudge = async (memberId: string, team: Registration | null) => {
    try {
      if (!team) return;
      const member = (await getTeamMembers(team.id)).find((candidate) => candidate.id === memberId)
        || selectedTeamMembers.find((candidate) => candidate.id === memberId);
      if (!member || !hasTeamMemberRole(member, 'accompanying_judge')) return;
      // Saving the source member invokes the same backend sync as registration.
      await updateTeamMember(member.id, { name: member.name });
      await loadJudges();
    } catch (e) { console.error('Sync accompanying judge failed', e); alert('随队评委同步失败'); }
  };

  const handleAddMember = async () => {
    if (!selectedTeam) return;
    try {
      const created = await createTeamMember({
        registrationId: selectedTeam.id, tournamentId: selectedTeam.tournamentId,
        name: newMember.name, role: newMember.role, school: newMember.school,
        year: newMember.year, contact: newMember.contact, experience: newMember.experience,
        teamName: selectedTeam.teamName, isCompeting: newMember.isCompeting,
      });
      setSelectedTeamMembers(prev => [...prev, created]);
      setTournamentMembers(prev => [...prev, created]);
      await loadJudges();
      setNewMember({ name: '', role: 'member', isCompeting: true, school: '', year: '', contact: '', experience: '' });
      setAddMemberDialog(false);
    } catch (e) { console.error('Add member failed', e); alert('添加失败'); }
  };

  const handleUpdatePayment = async (id: string, ps: PaymentStatus) => {
    try {
      await updateRegistrationPayment(id, ps);
      setRegistrations(prev => prev.map(r => r.id === id ? { ...r, paymentStatus: ps } : r));
      setAllRegistrations(prev => prev.map(r => r.id === id ? { ...r, paymentStatus: ps } : r));
    } catch (e) { console.error('Update payment failed', e); alert('更新失败'); }
  };

  const handleUpdateRegStatus = async (id: string, status: RegistrationStatus) => {
    try {
      await updateRegistrationStatus(id, status);
      if (selectedTeam?.id === id) setSelectedTeam(prev => prev && ({ ...prev, status }));
      setRegistrations(prev => prev.map(r => r.id === id ? { ...r, status } : r));
      setAllRegistrations(prev => prev.map(r => r.id === id ? { ...r, status } : r));
    } catch (e) { console.error('Update status failed', e); alert(e instanceof Error ? e.message : '更新失败'); }
  };

  const handleUpdateTeamInfo = async (id: string, updates: Partial<Registration>) => {
    try {
      await updateRegistration(id, updates);
      setRegistrations(prev => prev.map(r => r.id === id ? { ...r, ...updates } : r));
      if (selectedTeam?.id === id) setSelectedTeam(prev => prev ? { ...prev, ...updates } : null);
    } catch (e) { console.error('Update team info failed', e); alert('更新失败'); }
  };

  const handleDeleteTeam = async (id: string) => {
    if (!confirm('确认删除此队伍？不可恢复。')) return;
    try {
      if (tournamentId) {
        const assignedMatches = (await listMatchesByTournament(tournamentId))
          .filter((match) => match.sideAId === id || match.sideBId === id);
        if (assignedMatches.length > 0) {
          alert('此队伍已进入对阵，请先处理相关比赛记录');
          return;
        }
      }
      await deleteRegistration(id);
      setRegistrations(prev => prev.filter(r => r.id !== id));
      setAllRegistrations(prev => prev.filter(r => r.id !== id));
      setTournamentMembers(prev => prev.filter(member => member.registrationId !== id));
      setTeamDetailDialog(false);
    } catch (e) { console.error('Delete team failed', e); alert('删除失败'); }
  };

  const handleUpdateJudgeType = async (judgeId: string, types: JudgeType[]) => {
      setSavingJudgeId(judgeId);
    try {
      await updateJudgeTypes(judgeId, types);
      setJudges(prev => prev.map(j => j.id === judgeId ? { ...j, judgeTypes: types } : j));
    } catch (e) { console.error('Update judge type failed', e); alert('更新失败'); }
    finally { setSavingJudgeId(null); }
  };

  const handleUpdateJudge = async (judgeId: string, updates: Partial<Judge>) => {
    try {
      await pb.collection('judges').update(judgeId, updates);
      setJudges(prev => prev.map(j => j.id === judgeId ? { ...j, ...updates } : j));
    } catch (e) { console.error('Update judge failed', e); alert('更新失败'); }
  };

  const handleDeleteJudge = async (judgeId: string) => {
    if (!confirm('确认删除此评委？')) return;
    try {
      const tournamentMatches = await Promise.all(
        tournaments.map((tournament) => listMatchesByTournament(tournament.id))
      );
      if (tournamentMatches.flat().some((match) => match.judgeIds.includes(judgeId))) {
        alert('此评委已分配到比赛，请先从对阵中移除');
        return;
      }
      await pb.collection('judges').delete(judgeId);
      setJudges(prev => prev.filter(j => j.id !== judgeId));
    } catch (e) { console.error('Delete judge failed', e); alert('删除失败'); }
  };

  const handleAddJudge = async () => {
    try {
      if (!newJudge.fullName.trim()) throw new Error('请填写评委姓名');
      if (newJudge.judgeTypes.includes('随队评委') && !approvedBracketTeams.some(r => r.id === newJudge.teamId)) throw new Error('请选择随评所属队伍');
      const created = await createJudge({
        fullName: newJudge.fullName, experience: newJudge.experience,
        phone: newJudge.phone, wechatId: newJudge.wechatId,
        judgeTypes: newJudge.judgeTypes, status: 'approved',
        tournamentId, teamId: newJudge.judgeTypes.includes('随队评委') ? newJudge.teamId : '',
        obligationsLeft: 3, totalObligations: 3,
      });
      setJudges(prev => [created, ...prev]);
      setNewJudge({ fullName: '', experience: '', phone: '', wechatId: '', judgeTypes: [], teamId: '' });
      setAddJudgeDialog(false);
    } catch (e) { console.error('Add judge failed', e); alert(e instanceof Error ? e.message : '添加失败'); }
  };

  const handleSaveFormConfig = async () => {
    if (!tournamentId || !formConfig) return;
    if (formConfig.minTeamMembers < 1 || formConfig.maxTeamMembers < formConfig.minTeamMembers) {
      alert('人数上限须大于或等于人数下限'); return;
    }
    try {
      const body: Partial<FormConfig> = { ...formConfig, tournamentId };
      delete body.id;
      delete body.createdAt;
      delete body.updatedAt;
      if (formConfig.id && formConfig.id !== 'default') {
        await pb.collection('form_configs').update(formConfig.id, body);
      } else {
        await pb.collection('form_configs').create(body);
      }
      setFormConfig(await getFormConfig(tournamentId));
      setFormConfigDialog(false);
      alert('表单配置已保存');
    } catch (e) { console.error('Save form config failed', e); alert('保存失败'); }
  };

  const handleGenerateBracket = async () => {
    if (!tournamentId || approvedBracketTeams.length < 2) { alert('至少需要2支已通过审核的队伍'); return; }
    try {
      setBracketBusy(true);
      const teamIds = approvedBracketTeams.map(r => r.id);
      const newCircuit = await generateBracket(tournamentId, teamIds, bracketFormat);
      if (selectedTournament.current === tournamentId) setCircuit(newCircuit);
      alert('对阵已生成');
    } catch (e) { console.error('Generate bracket failed', e); alert(e instanceof Error ? e.message : '生成失败'); } finally { setBracketBusy(false); }
  };

  const handleAdvanceRound = async () => {
    if (!circuit) return;
    try {
      const next = await advanceEliminationRound(circuit);
      if (selectedTournament.current === circuit.tournamentId) setCircuit(next);
      alert('下一轮对阵已生成');
    } catch (e) {
      console.error('Advance round failed', e);
      alert(e instanceof Error ? e.message : '生成下一轮失败');
    }
  };

  const copyLink = (text: string) => {
    navigator.clipboard.writeText(text);
    alert('已复制到剪贴板');
  };

  /* ─── Tournament selector (shared) ─── */
  const renderTournamentSelector = () => (
    <FormControl size="small" sx={{ minWidth: 220 }}>
      <InputLabel>选择赛事</InputLabel>
      <Select value={tournamentId} onChange={e => { setCircuit(null); setRegistrations([]); setTournamentMembers([]); setFormConfig(null); setTournamentId(e.target.value); }} label="选择赛事">
        {tournaments.map(t => (
          <MenuItem key={t.id} value={t.id}>{t.title || t.name || t.id}</MenuItem>
        ))}
      </Select>
    </FormControl>
  );

  /* ═══════════════════ RENDER: Sections ═══════════════════ */

  const renderOverview = () => (
    <Stack spacing={2} sx={{ mb: 4 }}>
      <Box sx={{ ...PANEL_SX, py: 3, display: 'flex', justifyContent: 'space-around' }}>
        {[
          { label: '赛事数', value: tournaments.length, color: WX.green },
          { label: '报名队伍', value: crmStats.total, color: '#4f8cff' },
          { label: '已确认', value: crmStats.total - crmStats.pending, color: WX.greenDark },
          { label: '已缴费', value: crmStats.paid, color: WX.warning },
          { label: '评委总数', value: judges.length, color: '#6b5cff' },
        ].map((s, index, arr) => (
          <React.Fragment key={s.label}>
            <Box sx={{ textAlign: 'center', flex: 1 }}>
              <Typography variant="h5" sx={{ fontWeight: 700, color: s.color, mb: 0.5 }}>{s.value}</Typography>
              <Typography variant="caption" color="text.secondary">{s.label}</Typography>
            </Box>
            {index < arr.length - 1 && <Divider orientation="vertical" flexItem sx={{ mx: 2 }} />}
          </React.Fragment>
        ))}
      </Box>

      <Box sx={{ ...PANEL_SX, p: 2.5 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>当前赛事</Typography>
          {renderTournamentSelector()}
        </Stack>
        {currentTournament ? (
          <>
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>{currentTournament.title}</Typography>
            <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap' }}>
              <Chip size="small" label={currentTournament.type || '辩论赛'} sx={{ bgcolor: WX.greenLight, color: WX.greenDark }} />
              <Chip size="small" label={`${registrations.length} 支队伍`} />
              <Chip size="small" label={`${judges.length} 位评委`} />
              {circuit && <Chip size="small" label={circuit.status === 'published' ? '对阵已发布' : '对阵草稿'} color={circuit.status === 'published' ? 'success' : 'warning'} />}
            </Stack>
            <Divider sx={{ my: 2 }} />
            <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap' }}>
              <Button size="small" variant="text" sx={{ color: WX.green }} startIcon={<CopyIcon />}
                onClick={() => copyLink(`${window.location.origin}/tournaments/${tournamentId}/register`)}>
                复制报名链接
              </Button>
              <Button size="small" variant="text" sx={{ color: WX.green }} startIcon={<OpenIcon />}
                onClick={() => navigate(`/tournaments/${tournamentId}`)}>
                查看赛事
              </Button>
              <Button size="small" variant="text" sx={{ color: WX.green }} startIcon={<OpenIcon />}
                onClick={() => navigate(`/tournaments/${tournamentId}/register`)}>
                报名页
              </Button>
              <Button size="small" variant="text" sx={{ color: WX.green }} startIcon={<MatchIcon />}
                onClick={() => setSection('matches')}>
                对阵管理
              </Button>
              <Button size="small" variant="text" sx={{ color: WX.green }} startIcon={<SettingsIcon />}
                onClick={() => navigate('/tournament-organizer')}>
                评分规则
              </Button>
            </Stack>
          </>
        ) : (
          <Alert severity="info" sx={{ border: 'none' }}>暂无赛事，点击下方"创建新赛事"</Alert>
        )}
      </Box>

      <Box sx={{ ...PANEL_SX }}>
        <List disablePadding>
          {[
            { label: '创建新赛事', action: () => setSection('create'), icon: <AddIcon /> },
            { label: '配置报名表单', action: () => setSection('forms'), icon: <SettingsIcon /> },
            { label: '审核报名队伍', action: () => setSection('teams'), icon: <TeamsIcon /> },
          ].map((q, idx, arr) => (
            <React.Fragment key={q.label}>
              <ListItemButton onClick={q.action} sx={{ px: 3, py: 2 }}>
                <ListItemIcon sx={{ minWidth: 40, color: WX.green }}>{q.icon}</ListItemIcon>
                <ListItemText primary={q.label} primaryTypographyProps={{ fontSize: 16, color: '#191919' }} />
                <Typography color="text.secondary">›</Typography>
              </ListItemButton>
              {idx < arr.length - 1 && <Divider component="li" sx={{ ml: 8 }} />}
            </React.Fragment>
          ))}
        </List>
      </Box>
    </Stack>
  );

  const renderTeams = () => (
        <Stack spacing={3}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>队伍 / 报名管理</Typography>
        <Stack direction="row" spacing={1} alignItems="center">
          {renderTournamentSelector()}
          <IconButton onClick={() => tournamentId && loadRegistrations(tournamentId)} size="small">
            <RefreshIcon />
          </IconButton>
              </Stack>
              </Stack>

      {/* Stats */}
      <Stack direction="row" spacing={2}>
        <Chip label={`总计 ${teamStats.total}`} />
        <Chip label={`已通过 ${teamStats.approved}`} color="success" size="small" />
        <Chip label={`待审核 ${teamStats.pending}`} color="warning" size="small" />
              </Stack>

      {/* Search */}
      <TextField size="small" placeholder="搜索队伍名/队员/联系方式..."
        value={regSearch} onChange={e => setRegSearch(e.target.value)}
        InputProps={{ startAdornment: <SearchIcon sx={{ mr: 1, color: 'text.secondary' }} /> }}
        sx={{ maxWidth: 400 }}
      />

      {/* Table */}
      <TableContainer sx={{ borderRadius: 0, bgcolor: '#FFFFFF' }}>
              {loadingTeams ? (
          <Box sx={{ p: 4, textAlign: 'center' }}><Typography color="text.secondary">加载中...</Typography></Box>
        ) : filteredRegs.length === 0 ? (
          <Box sx={{ p: 3 }}>
            <Typography color="text.secondary" textAlign="center">
              暂无报名记录
            </Typography>
            {tournamentId ? (
              <Alert severity="info" sx={{ mt: 2 }}>
                若 PocketBase 里已有报名但列表为空，请先使用已授权管理员账户登录。
                服务端需配置 <code>PB_SUPERUSER_EMAIL</code>、<code>PB_SUPERUSER_PASSWORD</code> 以及{' '}
                <code>POCKETBASE_URL</code>；管理员凭据不能配置为 <code>VITE_</code> 浏览器变量。
              </Alert>
            ) : null}
          </Box>
              ) : (
                <Table size="small">
            <TableHead sx={{ bgcolor: '#FFFFFF', '& th': { borderBottom: '1px solid #E5E5E5', color: '#8c8c8c' } }}>
                    <TableRow>
                <TableCell>队伍</TableCell>
                      <TableCell>成员</TableCell>
                <TableCell>随评</TableCell>
                <TableCell>审核</TableCell>
                <TableCell>缴费</TableCell>
                <TableCell align="right">操作</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
              {filteredRegs.map(reg => (
                <TableRow key={reg.id} hover>
                        <TableCell>
                          <Stack direction="row" spacing={1} alignItems="center">
                      <Avatar sx={{ width: 32, height: 32, bgcolor: WX.green, fontSize: 14 }}>
                              {reg.teamName?.[0] || '队'}
                            </Avatar>
                            <Box>
                        <Typography variant="subtitle2">{reg.teamName || '未命名'}</Typography>
                            </Box>
                          </Stack>
                        </TableCell>
                        <TableCell>
                    {(() => {
                      const members = membersByReg.get(reg.id) || [];
                      const displayMembers = members.filter(
                        (m) => !hasTeamMemberRole(m, 'accompanying_judge') || hasTeamMemberRole(m, 'leader')
                      );
                      const names = displayMembers.length > 0
                        ? displayMembers.slice(0, 3).map(m => m.name).join('、')
                        : (reg.participants?.slice(0, 3).join('、') || '-');
                      const total = displayMembers.length || (reg.participants?.length || 0);
                      return (
                        <Typography variant="body2">
                          {names}{total > 3 ? ` +${total - 3}` : ''}
                          {total > 0 && <Typography component="span" variant="caption" color="text.secondary"> ({total}人)</Typography>}
                        </Typography>
                      );
                    })()}
                        </TableCell>
                        <TableCell>
                    {(() => {
                      const members = membersByReg.get(reg.id) || [];
                      const judges = members.filter(m => hasTeamMemberRole(m, 'accompanying_judge'));
                      return (
                        <Stack spacing={0.5}>
                          {judges.length > 0 ? (
                            <Stack direction="row" spacing={0.5} flexWrap="wrap">
                              {judges.map(j => (
                                <Chip key={j.id} size="small" label={j.name} sx={{ bgcolor: '#E8F5E9', color: '#2E7D32', fontSize: 12, height: 22 }} />
                              ))}
                            </Stack>
                          ) : reg.needsAccompanyingJudge ? (
                            <Chip size="small" label="需要代请" color="warning" variant="outlined" />
                          ) : (
                            <Typography variant="body2" color="text.secondary">-</Typography>
                          )}
                          {reg.judgeObligationsTotal != null && (
                            <Typography variant="caption" color="text.secondary">
                              义务 {reg.judgeObligationsRemaining ?? '-'} / {reg.judgeObligationsTotal} 待完成
                            </Typography>
                          )}
                        </Stack>
                      );
                    })()}
                        </TableCell>
                        <TableCell>
                    <Select size="small" value={reg.status || 'pending'}
                      onChange={e => handleUpdateRegStatus(reg.id, e.target.value as RegistrationStatus)}
                      sx={{ minWidth: 90, fontSize: 13 }}>
                            <MenuItem value="pending">待审核</MenuItem>
                            <MenuItem value="approved">已通过</MenuItem>
                            <MenuItem value="rejected">已拒绝</MenuItem>
                          </Select>
                        </TableCell>
                        <TableCell>
                    <Select size="small" value={reg.paymentStatus || 'pending'}
                      onChange={e => handleUpdatePayment(reg.id, e.target.value as PaymentStatus)}
                      sx={{ minWidth: 90, fontSize: 13 }}>
                            <MenuItem value="pending">待支付</MenuItem>
                            <MenuItem value="paid">已支付</MenuItem>
                            <MenuItem value="refunded">已退款</MenuItem>
                          </Select>
                        </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                      <Button size="small" onClick={() => handleViewTeamDetails(reg)}>详情</Button>
                      <IconButton size="small" color="error" onClick={() => handleDeleteTeam(reg.id)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
      </TableContainer>
        </Stack>
  );

  const renderJudges = () => (
        <Stack spacing={3}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="h6" sx={{ fontWeight: 700 }}>评委管理</Typography>
        <Stack direction="row" spacing={1}>
          <Button variant="contained" startIcon={<AddIcon />}
            sx={{ bgcolor: WX.green, '&:hover': { bgcolor: WX.greenDark } }}
            onClick={() => setAddJudgeDialog(true)}>
            添加评委
                </Button>
          <IconButton onClick={loadJudges} size="small"><RefreshIcon /></IconButton>
        </Stack>
              </Stack>

      <Stack direction="row" spacing={2}>
        <Chip label={`随队 ${judgeGroups.team.length}`} />
        <Chip label={`外聘 ${judgeGroups.external.length}`} color="primary" size="small" />
        <Chip label={`未分类 ${judgeGroups.unclassified.length}`} color="warning" size="small" />
      </Stack>

      <TableContainer sx={{ borderRadius: 0, bgcolor: '#FFFFFF' }}>
        {loadingJudges ? (
          <Box sx={{ p: 4, textAlign: 'center' }}><Typography color="text.secondary">加载中...</Typography></Box>
        ) : tournamentJudges.length === 0 ? (
          <Box sx={{ p: 4, textAlign: 'center' }}><Typography color="text.secondary">暂无评委</Typography></Box>
        ) : (
                    <Table size="small">
            <TableHead sx={{ bgcolor: '#FFFFFF', '& th': { borderBottom: '1px solid #E5E5E5', color: '#8c8c8c' } }}>
                        <TableRow>
                <TableCell>姓名</TableCell>
                <TableCell>经验</TableCell>
                <TableCell>联系方式</TableCell>
                <TableCell>所属队伍</TableCell>
                          <TableCell>类型</TableCell>
                <TableCell>义务</TableCell>
                <TableCell align="right">操作</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
              {tournamentJudges.map(j => (
                <TableRow key={j.id} hover>
                  <TableCell>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Avatar sx={{ width: 32, height: 32, bgcolor: '#722ED1', fontSize: 14 }}>{j.fullName?.[0] || '评'}</Avatar>
                      <Typography variant="subtitle2">{j.fullName}</Typography>
                    </Stack>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {j.experience || '-'}
                    </Typography>
                  </TableCell>
                  <TableCell><Typography variant="body2">{j.wechatId || j.phone || '-'}</Typography></TableCell>
                  <TableCell><Typography variant="body2">{j.teamName || '-'}</Typography></TableCell>
                  <TableCell>
                    <Select size="small" value={j.judgeTypes?.[0] || ''}
                      onChange={e => {
                        const t = e.target.value ? [e.target.value as JudgeType] : [];
                        setJudges(prev => prev.map(jj => jj.id === j.id ? { ...jj, judgeTypes: t } : jj));
                      }} sx={{ minWidth: 90, fontSize: 13 }}>
                      <MenuItem value="">未分类</MenuItem>
                      <MenuItem value="随队评委">随队评委</MenuItem>
                      <MenuItem value="外聘评委">外聘评委</MenuItem>
                      <MenuItem value="教学导师">教学导师</MenuItem>
                      <MenuItem value="技术裁判">技术裁判</MenuItem>
                    </Select>
                  </TableCell>
                  <TableCell><Typography variant="body2">{j.obligationsLeft ?? '-'} / {j.totalObligations ?? '-'}</Typography></TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                      <Button size="small" variant="outlined" disabled={savingJudgeId === j.id}
                        onClick={() => handleUpdateJudgeType(j.id, j.judgeTypes || [])}>
                        {savingJudgeId === j.id ? '...' : '保存'}
                      </Button>
                      <IconButton size="small" onClick={() => { setSelectedJudge(j); setJudgeDialog(true); }}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" color="error" onClick={() => handleDeleteJudge(j.id)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
        )}
      </TableContainer>
        </Stack>
  );

  const renderMatches = () => (
        <Stack spacing={3}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>对阵管理</Typography>
        <Stack direction="row" spacing={1} alignItems="center">
          {renderTournamentSelector()}
          <Button variant="outlined" size="small" disabled={!tournamentId} onClick={() => setAdvancedMatchesOpen(true)}>
            新增对阵
                    </Button>
                </Stack>
              </Stack>

      {!tournamentId ? (
        <Alert severity="info">请先选择赛事</Alert>
      ) : (
        <>
          <Stack direction="row" spacing={2} sx={{ flexWrap: 'wrap' }}>
            {!circuit && <label>赛制{'\u3000'}<select value={bracketFormat} onChange={e => setBracketFormat(e.target.value as Circuit['bracketType'])}>
              <option value="single_elimination">单败淘汰</option><option value="round_robin">单循环</option>
            </select></label>}
            {!circuit && (
              <Button variant="contained" onClick={handleGenerateBracket}
                disabled={bracketBusy || approvedBracketTeams.length < 2 || approvedBracketTeams.length > 256}
                sx={{ bgcolor: WX.green, '&:hover': { bgcolor: WX.greenDark } }}>
                自动生成对阵 ({approvedBracketTeams.length} 支已审核队伍)
              </Button>
            )}
              {circuit && (
              <Stack direction="row" spacing={1}>
                <Chip label={`${circuit.rounds.length} 轮`} />
                <Chip label="已发布" color="success" />
                {circuit.bracketType === 'single_elimination'
                  && circuit.rounds[circuit.rounds.length - 1]?.matches.every(m => ['正方胜','反方胜','轮空晋级'].includes(m.result || ''))
                  && (circuit.rounds[circuit.rounds.length - 1]?.matches.length || 0) > 1 && (
                    <Button variant="outlined" size="small" onClick={handleAdvanceRound}>
                      生成下一轮
                    </Button>
                  )}
              </Stack>
            )}
          </Stack>

          {!circuit && approvedBracketTeams.length >= 2 && approvedBracketTeams.length <= 256 && <>
            <Typography variant="subtitle1">{bracketFormat === 'single_elimination' ? '淘汰赛对阵预览' : '循环赛首轮预览'} · 生成后发布</Typography>
            <BracketBoard rounds={bracketFormat === 'single_elimination' ? eliminationPreview(approvedBracketTeams.map(r => r.teamName || r.id)) : [{title:'第1轮', games:approvedBracketTeams.slice(0,Math.ceil(approvedBracketTeams.length/2)).flatMap((r,i) => {
              const opponent=approvedBracketTeams[approvedBracketTeams.length + approvedBracketTeams.length%2 - 1 - i];
              return opponent ? [{a:r.teamName || r.id, b:opponent.teamName || opponent.id}] : [];
            })}]} />
          </>}
          {circuit && circuit.tournamentId === tournamentId && <>
            <Typography variant="subtitle1">赛事对阵图 · 点击场次编辑</Typography>
            <BracketBoard edit={setEditingMatchId} rounds={circuit.rounds.map(r => ({
              title:r.roundName, games:r.matches.map(m => ({id:m.id, code:m.sourceMatchCode, result:m.result,
                a:registrations.find(t => t.id === m.sideAId)?.teamName || m.sideAId || '待定',
                b:registrations.find(t => t.id === m.sideBId)?.teamName || m.sideBId || '轮空'}))
            }))} />
          </>}
          {circuit?.tournamentId === tournamentId && circuit?.rounds.map(round => (
            <Box key={round.id} sx={{ p: 2.5, bgcolor: '#FFFFFF', border: `1px solid ${WX.border}`, mb: 2 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 2 }}>{round.roundName}</Typography>
              {currentTournament?.playersPerTeam === 1 && circuit.bracketType === 'single_elimination' && <Typography variant="body2" sx={{mb:1}}>个人赛 · 每场 {round.matches.length <= 2 ? 3 : 1} 位投票评委（主席另计）</Typography>}
                        <Table size="small">
                <TableHead sx={{ bgcolor: '#FFFFFF', '& th': { borderBottom: '1px solid #E5E5E5', color: '#8c8c8c' } }}>
                            <TableRow>
                    <TableCell>#</TableCell>
                              <TableCell>正方</TableCell>
                              <TableCell>反方</TableCell>
                              <TableCell>评委</TableCell>
                              <TableCell>主席 / 主控</TableCell>
                              <TableCell>房间</TableCell>
                              <TableCell>结果</TableCell>
                              <TableCell align="right">操作</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                  {round.matches.map((m, i) => (
                    <TableRow key={m.id}>
                      <TableCell>
                        <Button size="small" aria-label={`编辑场次 ${m.sourceMatchCode || `${round.roundName}-${i + 1}`}`}
                          onClick={() => setEditingMatchId(m.id)}>
                          {m.sourceMatchCode || i + 1}
                        </Button>
                      </TableCell>
                      <TableCell>{registrations.find((reg) => reg.id === m.sideAId)?.teamName || m.sideAName || m.sideAId?.slice(0, 8) || '轮空'}</TableCell>
                      <TableCell>{registrations.find((reg) => reg.id === m.sideBId)?.teamName || m.sideBName || m.sideBId?.slice(0, 8) || '轮空'}</TableCell>
                      <TableCell>{m.judgeIds.length ? m.judgeIds.map(id => judges.find(j => j.id === id)?.fullName || id).join('、') : m.sourceJudgeText || '待分配'}</TableCell>
                      <TableCell>
                        <Typography variant="body2">
                          {judges.find((judge) => judge.id === m.chairmanId)?.fullName || '主席待分配'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {m.hostName || '主控未记录'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{m.meetingNumber || m.room || '-'}</Typography>
                        <Typography variant="caption" color="text.secondary">{m.matchTime || ''}</Typography>
                      </TableCell>
                                <TableCell>
                        <MatchLiveStatus status={roomStatuses[m.id]} connected={roomStatusConnected} />
                        {m.result ? (
                          <Stack spacing={0.25}>
                            <Chip size="small" label={m.result} color="success" />
                            {m.voteResult && <Typography variant="caption">票型：{m.voteResult}</Typography>}
                            {m.bestDebater && <Typography variant="caption">最佳：{m.bestDebater}</Typography>}
                          </Stack>
                        ) : (
                          null
                                  )}
                                </TableCell>
                      <TableCell align="right">
                        <Button size="small" onClick={() => setEditingMatchId(m.id)}>详情</Button>
                      </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
            </Box>
                  ))}

          {!circuit && (
            <Alert severity="info">尚未生成对阵，请先确保有足够的参赛队伍</Alert>
              )}
        </>
      )}
    </Stack>
  );

  const renderScoring = () => (
        <Stack spacing={3}>
      <Typography variant="h6" sx={{ fontWeight: 700 }}>评分管理</Typography>
      {renderTournamentSelector()}

              {circuit ? (
        <TableContainer sx={{ borderRadius: 0, bgcolor: '#FFFFFF' }}>
          <Table size="small">
            <TableHead sx={{ bgcolor: '#FFFFFF', '& th': { borderBottom: '1px solid #E5E5E5', color: '#8c8c8c' } }}>
                    <TableRow>
                <TableCell>轮次</TableCell>
                      <TableCell>比赛</TableCell>
                      <TableCell>评委</TableCell>
                      <TableCell>评分状态</TableCell>
                <TableCell align="right">操作</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {circuit.rounds.flatMap(round =>
                      round.matches.flatMap(match =>
                  match.judgeIds.length > 0 ? match.judgeIds.map(jId => {
                    const judge = judges.find(j => j.id === jId);
                          return (
                      <TableRow key={`${match.id}-${jId}`}>
                        <TableCell>{round.roundName}</TableCell>
                        <TableCell>{(registrations.find((reg) => reg.id === match.sideAId)?.teamName || match.sideAName || match.sideAId?.slice(0, 6) || '轮空') + ' vs ' + (registrations.find((reg) => reg.id === match.sideBId)?.teamName || match.sideBName || match.sideBId?.slice(0, 6) || '轮空')}</TableCell>
                        <TableCell>{judge?.fullName || jId.slice(0, 8)}</TableCell>
                        <TableCell><Chip size="small" label={match.result ? '已评分' : '待评分'} color={match.result ? 'success' : 'default'} variant="outlined" /></TableCell>
                        <TableCell align="right">
                          <Button size="small" onClick={() => navigate(`/tournaments/${tournamentId}`)}>
                            查看场次
                                </Button>
                              </TableCell>
                            </TableRow>
                          );
                  }) : [
                    <TableRow key={match.id}>
                      <TableCell>{round.roundName}</TableCell>
                      <TableCell>{(registrations.find((reg) => reg.id === match.sideAId)?.teamName || match.sideAName || match.sideAId?.slice(0, 6) || '轮空') + ' vs ' + (registrations.find((reg) => reg.id === match.sideBId)?.teamName || match.sideBName || match.sideBId?.slice(0, 6) || '轮空')}</TableCell>
                      <TableCell colSpan={3}><Typography variant="body2" color="text.secondary">未分配评委</Typography></TableCell>
                    </TableRow>
                  ]
                      )
                    )}
                  </TableBody>
                </Table>
        </TableContainer>
              ) : (
        <Alert severity="info">请先在"对阵管理"中生成对阵</Alert>
              )}
        </Stack>
  );

  const renderForms = () => (
    <Stack spacing={3}>
      <Alert severity="success" sx={{ bgcolor: '#edf9f2', color: WX.textPrimary }}>
        第一步：先为当前赛事设计报名表单并保存，再公开报名链接。收到报名后进入「2 报名审核」。
      </Alert>
      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>报名表单 CRM（公开链接）</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            此处配置会<strong>直接决定</strong>选手打开「复制报名链接」后看到的表单；字段与队员信息列可在此统一编辑。
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setSection('create')}>
            新建赛事
          </Button>
          {renderTournamentSelector()}
          <Button
            variant="outlined"
            startIcon={<CopyIcon />}
            disabled={!tournamentId}
            onClick={() => copyLink(`${window.location.origin}/tournaments/${tournamentId}/register`)}
          >
            复制报名链接
          </Button>
          <Button
            variant="contained"
            startIcon={<EditIcon />}
            sx={{ bgcolor: WX.green, '&:hover': { bgcolor: WX.greenDark } }}
            onClick={async () => {
              if (!tournamentId) return;
              await loadFormConfig_(tournamentId);
              setFormConfigDialog(true);
            }}
            disabled={!tournamentId}
          >
            编辑表单
          </Button>
        </Stack>
      </Stack>

      {!tournamentId ? (
        <Alert severity="info">请先在上方下拉框选择赛事</Alert>
      ) : formConfig ? (
        <Box
          sx={{
            borderRadius: 2,
            overflow: 'hidden',
            border: '1px solid #E5E5E5',
            bgcolor: '#FAFAFA',
          }}
        >
          <Box sx={{ px: 2.5, py: 2, bgcolor: '#FFFFFF', borderBottom: `1px solid ${WX.border}` }}>
            <Typography sx={{ fontWeight: 700, fontSize: 16 }}>{formConfig.title}</Typography>
            {formConfig.description ? (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {formConfig.description}
              </Typography>
            ) : null}
          </Box>
          <Box sx={{ px: 2.5, py: 2 }}>
            <Stack direction="row" spacing={1} sx={{ mb: 2 }} flexWrap="wrap">
              <Chip size="small" label={`队员 ${formConfig.minTeamMembers}–${formConfig.maxTeamMembers} 人`} />
              <Chip size="small" label={formConfig.allowJudgeSelection ? '随评：开' : '随评：关'} />
              <Chip size="small" label={`队员信息列 ${formConfig.memberInfoFields?.length ?? 0} 项`} />
            </Stack>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
              公开页字段预览（{getRegistrationFormDisplayFields(formConfig).length} 项）—{' '}
              <strong>顺序与报名链接一致</strong>：领队等信息 →{` `}
              {formConfig.allowJudgeSelection ? '随队评委 → ' : '（随队评委已关，公开页不展示）'}
              队员信息块
            </Typography>
            <Stack spacing={0}>
              {getRegistrationFormDisplayFields(formConfig).map((f) => (
                <Box key={f.id}>
                  <Box
                    sx={{
                      py: 1.25,
                      px: 1,
                      borderBottom: `1px solid ${WX.border}`,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      bgcolor: '#FFFFFF',
                    }}
                  >
                    <Typography variant="body2">{f.label}</Typography>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Chip label={f.type} size="small" variant="outlined" sx={{ height: 22, fontSize: '0.7rem' }} />
                      {f.required ? (
                        <Chip label="必填" size="small" color="success" sx={{ height: 22, fontSize: '0.7rem' }} />
                      ) : (
                        <Chip label="选填" size="small" variant="outlined" sx={{ height: 22, fontSize: '0.7rem', color: '#888' }} />
                      )}
                    </Stack>
                  </Box>
                  {f.type === 'team_members' && (formConfig.memberInfoFields?.length ?? 0) > 0 ? (
                    <Box sx={{ px: 1.5, py: 1, bgcolor: '#F9F9F9', borderBottom: `1px solid ${WX.border}` }}>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                        每名队员填写（与「编辑表单」内配置一致）
                      </Typography>
                      <Stack direction="row" flexWrap="wrap" gap={0.5}>
                        {[...(formConfig.memberInfoFields || [])]
                          .sort((a, b) => a.order - b.order)
                          .map((mf) => (
                            <Chip
                              key={mf.id}
                              size="small"
                              label={`${mf.label}${mf.required ? ' *' : ''}`}
                              variant="outlined"
                              sx={{ height: 22, fontSize: '0.7rem' }}
                            />
                          ))}
                      </Stack>
                    </Box>
                  ) : null}
                </Box>
              ))}
            </Stack>
            <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
              <Button variant="outlined" onClick={() => setSection('teams')}>下一步：报名审核</Button>
            </Stack>
          </Box>
        </Box>
      ) : (
        <Alert severity="info">点击「编辑表单」开始配置</Alert>
      )}
    </Stack>
  );

  /* ═══════════════════ MAIN LAYOUT ═══════════════════ */
  if (!isAdmin) {
    return (
      <Box sx={{ minHeight: '100vh', bgcolor: WX.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 3 }}>
        <Paper sx={{ ...PANEL_SX, p: 4, maxWidth: 440, width: '100%' }}>
          <Typography variant="h5" sx={{ fontWeight: 700, mb: 2 }}>管理员登录</Typography>
          <Alert severity="warning" sx={{ mb: 3 }}>
            只有已授权的管理员账户可以打开管理后台和读取报名资料。
          </Alert>
          <Button variant="contained" fullWidth onClick={() => navigate('/login')} sx={{ bgcolor: WX.green }}>
            前往登录
          </Button>
        </Paper>
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', minHeight: 'calc(100vh - 130px)', bgcolor: WX.bg }}>
      {/* ─── Left Sidebar ─── */}
      <Box
        sx={{
          width: 200,
          minWidth: 200,
          bgcolor: WX.sidebar,
          borderRight: `1px solid ${WX.border}`,
          borderRadius: 0,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Box sx={{ p: 2.5, borderBottom: `1px solid ${WX.border}` }}>
          <Typography variant="subtitle1" sx={{ color: WX.textPrimary, fontWeight: 700, fontSize: 16 }}>
            ADA辩论 管理
          </Typography>
          <Typography variant="caption" sx={{ color: WX.textSecondary }}>
            管理后台
          </Typography>
        </Box>
        <List sx={{ flex: 1, py: 2 }}>
          <Typography variant="caption" sx={{ display: 'block', px: 3, pb: 1, color: WX.textSecondary }}>
            赛事运营流程
          </Typography>
          {sidebarItems.map(item => (
            <ListItemButton
              key={item.key}
              selected={section === item.key}
              onClick={() => setSection(item.key)}
              sx={{
                py: 1.5,
                px: 3,
                color: section === item.key ? WX.sidebarActive : WX.textPrimary,
                bgcolor: section === item.key ? WX.greenLight : 'transparent',
                borderLeft: section === item.key ? `3px solid ${WX.sidebarActive}` : '3px solid transparent',
                '&:hover': { bgcolor: WX.sidebarHover },
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <ListItemIcon sx={{ color: section === item.key ? WX.sidebarActive : WX.textSecondary, minWidth: 32 }}>{item.icon}</ListItemIcon>
              <ListItemText primary={item.label} primaryTypographyProps={{ fontSize: 14, fontWeight: section === item.key ? 600 : 400 }} />
            </ListItemButton>
          ))}
        </List>
      </Box>

      {/* ─── Main Content ─── */}
      <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', bgcolor: WX.bg, overflow: 'hidden' }}>
        {/* Top Flat Header */}
        <Box sx={{ px: 4, py: 2.5, bgcolor: '#FFFFFF', borderBottom: `1px solid ${WX.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography variant="h6" sx={{ fontWeight: 500, color: '#191919' }}>
            {sidebarItems.find((s) => s.key === section)?.label}
          </Typography>
          {section !== 'create' && renderTournamentSelector()}
        </Box>

        {/* Scrollable Content Area */}
        <Box sx={{ flex: 1, p: 4, overflow: 'auto' }}>
        {section === 'archives' && <ResultArchiveManager onClose={() => setSection('overview')} />}
        {section === 'overview' && renderOverview()}
        {section === 'teams' && renderTeams()}
        {section === 'judges' && renderJudges()}
        {section === 'matches' && renderMatches()}
        {section === 'scoring' && renderScoring()}
        {section === 'forms' && renderForms()}
        {section === 'create' && <CreateTournament embedded onSuccess={(id) => {
          loadTournaments().then(() => {
            setTournamentId(id);
            setSection('forms');
          });
        }} />}
        </Box>
      </Box>

      {/* ═══════════════════ DIALOGS ═══════════════════ */}
      <MatchEditorDialog matchId={editingMatchId} onClose={() => setEditingMatchId(null)}
        onSaved={() => { if (tournamentId) void loadCircuit_(tournamentId); }} />
      <Dialog open={advancedMatchesOpen} onClose={() => setAdvancedMatchesOpen(false)} maxWidth="xl" fullWidth>
        <DialogTitle>新增对阵</DialogTitle>
        <DialogContent dividers>
          {advancedMatchesOpen && <ManageMatches createOnly tournamentId={tournamentId}
            onMatchesChanged={() => { if (tournamentId) void loadCircuit_(tournamentId); }} />}
        </DialogContent>
        <DialogActions><Button onClick={() => setAdvancedMatchesOpen(false)}>关闭</Button></DialogActions>
      </Dialog>

      {/* Team Detail Dialog */}
      <Dialog open={teamDetailDialog} onClose={() => setTeamDetailDialog(false)} maxWidth="lg" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>队伍详情 — {selectedTeam?.teamName}</Typography>
          <Stack direction="row" spacing={1}>
            <Button size="small" variant="outlined" onClick={() => setEditingTeam(!editingTeam)}>
              {editingTeam ? '取消编辑' : '编辑'}
            </Button>
            <Button size="small" variant="outlined" color="error"
              onClick={() => selectedTeam && handleDeleteTeam(selectedTeam.id)}>删除</Button>
            <Button size="small" variant="outlined"
              onClick={() => selectedTeamMembers.filter(m => hasTeamMemberRole(m, 'accompanying_judge')).forEach(m => syncJudge(m.id, selectedTeam))}>
              同步评委
            </Button>
          </Stack>
        </DialogTitle>
        <DialogContent>
          {selectedTeam && (
            <Stack spacing={3} sx={{ mt: 1 }}>
              <Grid container spacing={2}>
                <Grid item xs={12} sm={6}>
                  <TextField label="队伍名称" value={selectedTeam.teamName} fullWidth size="small"
                    InputProps={{ readOnly: !editingTeam }}
                    onChange={e => setSelectedTeam(prev => prev ? { ...prev, teamName: e.target.value } : null)} />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField label="联系方式" value={selectedTeam.contact || ''} fullWidth size="small"
                    InputProps={{ readOnly: !editingTeam }}
                    onChange={e => setSelectedTeam(prev => prev ? { ...prev, contact: e.target.value } : null)} />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField select label="是否需要代请评委" value={selectedTeam.needsAccompanyingJudge ? 'yes' : 'no'} fullWidth size="small"
                    disabled={!editingTeam}
                    onChange={e => setSelectedTeam(prev => prev ? { ...prev, needsAccompanyingJudge: e.target.value === 'yes' } : null)}>
                    <MenuItem value="yes">需要</MenuItem>
                    <MenuItem value="no">不需要</MenuItem>
                  </TextField>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField label="随评履历审核" value={selectedTeam.judgeReview || ''} fullWidth size="small"
                    InputProps={{ readOnly: !editingTeam }}
                    onChange={e => setSelectedTeam(prev => prev ? { ...prev, judgeReview: e.target.value } : null)} />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField label="随评剩余义务" type="number" value={selectedTeam.judgeObligationsRemaining ?? ''} fullWidth size="small"
                    InputProps={{ readOnly: !editingTeam }}
                    onChange={e => setSelectedTeam(prev => prev ? { ...prev, judgeObligationsRemaining: e.target.value === '' ? undefined : Number(e.target.value) } : null)} />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField label="随评总义务" type="number" value={selectedTeam.judgeObligationsTotal ?? ''} fullWidth size="small"
                    InputProps={{ readOnly: !editingTeam }}
                    onChange={e => setSelectedTeam(prev => prev ? { ...prev, judgeObligationsTotal: e.target.value === '' ? undefined : Number(e.target.value) } : null)} />
                </Grid>
                <Grid item xs={12}>
                  <ApplicationFiles registrationId={selectedTeam.id} />
                  <TextField label="组委备注" value={(selectedTeam.notes || '').split('__form_detail__')[0].trimEnd()} fullWidth size="small"
                    InputProps={{ readOnly: !editingTeam }}
                    onChange={e => setSelectedTeam(prev => prev ? { ...prev, notes: e.target.value.replace(/__form_detail__/g, '') + (prev.notes?.includes('__form_detail__') ? '\n__form_detail__' + prev.notes.split('__form_detail__').slice(1).join('__form_detail__') : '') } : null)} />
                </Grid>
                </Grid>
                {editingTeam && (
                <Button variant="contained" sx={{ bgcolor: WX.green, '&:hover': { bgcolor: WX.greenDark }, alignSelf: 'flex-start' }}
                  onClick={() => { if (selectedTeam) { handleUpdateTeamInfo(selectedTeam.id, {
                    teamName: selectedTeam.teamName,
                    contact: selectedTeam.contact,
                    needsAccompanyingJudge: selectedTeam.needsAccompanyingJudge,
                    judgeReview: selectedTeam.judgeReview,
                    judgeObligationsRemaining: selectedTeam.judgeObligationsRemaining,
                    judgeObligationsTotal: selectedTeam.judgeObligationsTotal,
                    notes: selectedTeam.notes,
                  }); setEditingTeam(false); } }}>
                        保存更改
                      </Button>
              )}

              <Divider />
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>队员列表</Typography>
                <Button size="small" startIcon={<AddIcon />} onClick={() => setAddMemberDialog(true)}>添加队员</Button>
              </Stack>
              <Typography variant="caption" color="text.secondary">
                领队和随评也可选择参赛；选择参赛后即可加入上场名单。修改此项不会移除已保存的场次名单。
              </Typography>
              <Table size="small">
                <TableHead sx={{ bgcolor: '#FFFFFF', '& th': { borderBottom: '1px solid #E5E5E5', color: '#8c8c8c' } }}>
                    <TableRow>
                      <TableCell>姓名</TableCell>
                      <TableCell>角色</TableCell>
                      <TableCell>是否参赛</TableCell>
                      <TableCell>学校</TableCell>
                      <TableCell>年级</TableCell>
                      <TableCell>联系方式</TableCell>
                      <TableCell>报名资料 / 履历</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                  {[...selectedTeamMembers]
                    .sort((a, b) => {
                      const order = { leader: 0, member: 1, accompanying_judge: 2 };
                      return (order[a.role] ?? 1) - (order[b.role] ?? 1);
                    })
                    .map(m => (
                    <TableRow key={m.id} sx={{
                      bgcolor: hasTeamMemberRole(m, 'accompanying_judge') ? '#F3E5F5' : hasTeamMemberRole(m, 'leader') ? '#FFF8E1' : 'inherit',
                    }}>
                        <TableCell>
                        <TextField size="small" value={m.name} fullWidth variant="standard"
                          onChange={e => handleUpdateTeamMember(m.id, { name: e.target.value })} />
                        </TableCell>
                        <TableCell>
                        <Select size="small" value={m.role} variant="standard"
                          onChange={e => handleUpdateTeamMember(m.id, { role: e.target.value as TeamMember['role'] })}>
                            <MenuItem value="leader">领队</MenuItem>
                            <MenuItem value="accompanying_judge">随评</MenuItem>
                            <MenuItem value="member">队员</MenuItem>
                          </Select>
                          {m.roles && m.roles.length > 1 && (
                            <Typography variant="caption" display="block" color="text.secondary">
                              导入角色：{teamMemberRoleLabel(m)}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell>
                          <Select size="small" value={m.isCompeting !== false ? 'yes' : 'no'}
                            inputProps={{ 'aria-label': `${m.name}是否参赛` }}
                            onChange={e => handleUpdateTeamMember(m.id, { isCompeting: e.target.value === 'yes' })}>
                            <MenuItem value="yes">参赛</MenuItem>
                            <MenuItem value="no">不参赛</MenuItem>
                          </Select>
                        </TableCell>
                        <TableCell>
                        <TextField size="small" value={m.school || ''} variant="standard"
                          onChange={e => handleUpdateTeamMember(m.id, { school: e.target.value })} />
                        </TableCell>
                        <TableCell>
                        <TextField size="small" value={m.year || ''} variant="standard"
                          onChange={e => handleUpdateTeamMember(m.id, { year: e.target.value })} />
                        </TableCell>
                        <TableCell>
                        <TextField size="small" value={m.contact || ''} variant="standard"
                          onChange={e => handleUpdateTeamMember(m.id, { contact: e.target.value })} />
                        </TableCell>
                        <TableCell>
                        <Stack direction="row" alignItems="center" spacing={0.5}>
                          <Typography variant="body2" sx={{ maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {m.experience || m.sourceProfile || '-'}
                            </Typography>
                          <IconButton size="small" onClick={() => { setSelectedMember(m); setExperienceDialog(true); }}>
                            <EditIcon sx={{ fontSize: 14 }} />
                            </IconButton>
                        </Stack>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
            </Stack>
          )}
        </DialogContent>
        <DialogActions><Button onClick={() => setTeamDetailDialog(false)}>关闭</Button></DialogActions>
      </Dialog>

      {/* Add Member Dialog */}
      <Dialog open={addMemberDialog} onClose={() => setAddMemberDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>添加队员</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="姓名" value={newMember.name} onChange={e => setNewMember(p => ({ ...p, name: e.target.value }))} fullWidth required />
            <FormControl fullWidth>
              <InputLabel>角色</InputLabel>
              <Select value={newMember.role} onChange={e => setNewMember(p => ({ ...p, role: e.target.value as TeamMember['role'] }))} label="角色">
                <MenuItem value="leader">领队</MenuItem>
                <MenuItem value="accompanying_judge">随评</MenuItem>
                <MenuItem value="member">队员</MenuItem>
              </Select>
            </FormControl>
            <FormControlLabel control={<Switch checked={newMember.isCompeting}
              onChange={(_, checked) => setNewMember(p => ({ ...p, isCompeting: checked }))} />}
              label={newMember.isCompeting ? '参赛' : '不参赛'} />
            <TextField label="学校" value={newMember.school} onChange={e => setNewMember(p => ({ ...p, school: e.target.value }))} fullWidth />
            <TextField label="年级" value={newMember.year} onChange={e => setNewMember(p => ({ ...p, year: e.target.value }))} fullWidth />
            <TextField label="联系方式" value={newMember.contact} onChange={e => setNewMember(p => ({ ...p, contact: e.target.value }))} fullWidth />
            <TextField label="经验" value={newMember.experience} onChange={e => setNewMember(p => ({ ...p, experience: e.target.value }))} fullWidth multiline rows={3} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddMemberDialog(false)}>取消</Button>
          <Button onClick={handleAddMember} variant="contained" disabled={!newMember.name.trim()}
            sx={{ bgcolor: WX.green, '&:hover': { bgcolor: WX.greenDark } }}>添加</Button>
        </DialogActions>
      </Dialog>

      {/* Judge Edit Dialog */}
      <Dialog open={judgeDialog} onClose={() => setJudgeDialog(false)} maxWidth="md" fullWidth>
        <DialogTitle>编辑评委 — {selectedJudge?.fullName}</DialogTitle>
        <DialogContent>
          {selectedJudge && (
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField label="姓名" value={selectedJudge.fullName}
                onChange={e => setSelectedJudge({ ...selectedJudge, fullName: e.target.value })} fullWidth />
              <TextField label="经验" value={selectedJudge.experience || ''}
                onChange={e => setSelectedJudge({ ...selectedJudge, experience: e.target.value })} fullWidth multiline rows={3} />
              <TextField label="备注" value={selectedJudge.comments || ''}
                onChange={e => setSelectedJudge({ ...selectedJudge, comments: e.target.value })} fullWidth multiline rows={2} />
              <TextField label="微信" value={selectedJudge.wechatId || ''}
                onChange={e => setSelectedJudge({ ...selectedJudge, wechatId: e.target.value })} fullWidth />
              <FormControl fullWidth>
                <InputLabel>评委类型</InputLabel>
                <Select value={selectedJudge.judgeTypes?.[0] || ''} label="评委类型"
                  onChange={e => setSelectedJudge({ ...selectedJudge, judgeTypes: e.target.value ? [e.target.value as JudgeType] : [] })}>
                  <MenuItem value="">未分类</MenuItem>
                  <MenuItem value="随队评委">随队评委</MenuItem>
                  <MenuItem value="外聘评委">外聘评委</MenuItem>
                  <MenuItem value="教学导师">教学导师</MenuItem>
                  <MenuItem value="技术裁判">技术裁判</MenuItem>
                </Select>
              </FormControl>
              <Stack direction="row" spacing={2}>
                <TextField label="剩余义务" type="number" value={selectedJudge.obligationsLeft || 0}
                  onChange={e => setSelectedJudge({ ...selectedJudge, obligationsLeft: parseInt(e.target.value) || 0 })} fullWidth />
                <TextField label="总义务" type="number" value={selectedJudge.totalObligations || 0}
                  onChange={e => setSelectedJudge({ ...selectedJudge, totalObligations: parseInt(e.target.value) || 0 })} fullWidth />
              </Stack>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setJudgeDialog(false)}>取消</Button>
          <Button variant="contained" sx={{ bgcolor: WX.green, '&:hover': { bgcolor: WX.greenDark } }}
            onClick={() => {
              if (selectedJudge) {
                handleUpdateJudge(selectedJudge.id, {
                  fullName: selectedJudge.fullName, experience: selectedJudge.experience,
                  comments: selectedJudge.comments, wechatId: selectedJudge.wechatId,
                  judgeTypes: selectedJudge.judgeTypes,
                  obligationsLeft: selectedJudge.obligationsLeft, totalObligations: selectedJudge.totalObligations,
                });
              }
              setJudgeDialog(false);
            }}>保存</Button>
        </DialogActions>
      </Dialog>

      {/* Add Judge Dialog */}
      <Dialog open={addJudgeDialog} onClose={() => setAddJudgeDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>添加评委</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {newJudge.judgeTypes.includes('随队评委') && <TextField select label="所属队伍或选手" value={newJudge.teamId} onChange={e => setNewJudge(p => ({ ...p, teamId: e.target.value }))}>
              {approvedBracketTeams.map(team => <MenuItem key={team.id} value={team.id}>{team.teamName}</MenuItem>)}
            </TextField>}
            <TextField label="姓名" value={newJudge.fullName} onChange={e => setNewJudge(p => ({ ...p, fullName: e.target.value }))} fullWidth required />
            <TextField label="经验" value={newJudge.experience} onChange={e => setNewJudge(p => ({ ...p, experience: e.target.value }))} fullWidth multiline rows={3} />
            <TextField label="电话" value={newJudge.phone} onChange={e => setNewJudge(p => ({ ...p, phone: e.target.value }))} fullWidth />
            <TextField label="微信" value={newJudge.wechatId} onChange={e => setNewJudge(p => ({ ...p, wechatId: e.target.value }))} fullWidth />
            <FormControl fullWidth>
              <InputLabel>评委类型</InputLabel>
              <Select value={newJudge.judgeTypes[0] || ''} label="评委类型"
                onChange={e => setNewJudge(p => ({ ...p, judgeTypes: e.target.value ? [e.target.value as JudgeType] : [] }))}>
                <MenuItem value="">未分类</MenuItem>
                <MenuItem value="随队评委">随队评委</MenuItem>
                <MenuItem value="外聘评委">外聘评委</MenuItem>
                <MenuItem value="教学导师">教学导师</MenuItem>
                <MenuItem value="技术裁判">技术裁判</MenuItem>
              </Select>
            </FormControl>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddJudgeDialog(false)}>取消</Button>
          <Button variant="contained" disabled={!newJudge.fullName.trim()} onClick={handleAddJudge}
            sx={{ bgcolor: WX.green, '&:hover': { bgcolor: WX.greenDark } }}>添加</Button>
        </DialogActions>
      </Dialog>

      {/* Form Config Dialog — 微信式分段编辑 */}
      <Dialog
        open={formConfigDialog}
        onClose={() => setFormConfigDialog(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: 2, maxHeight: '92vh' } }}
      >
        <DialogTitle
          sx={{
            py: 2,
            px: 2,
            borderBottom: '1px solid #EDEDED',
            bgcolor: '#FAFAFA',
            fontWeight: 700,
            fontSize: 17,
          }}
        >
          报名表单
        </DialogTitle>
        <DialogContent sx={{ bgcolor: '#EDEDED', p: 2 }}>
          {formConfig && (
            <Stack spacing={2}>
              <Paper elevation={0} sx={{ borderRadius: 2, overflow: 'hidden' }}>
                <Box sx={{ px: 2, py: 1.25, bgcolor: '#F7F7F7', borderBottom: '1px solid #EDEDED' }}>
                  <Typography variant="caption" sx={{ color: '#888', letterSpacing: 0.2 }}>
                    展示文案
                  </Typography>
                </Box>
                <Stack spacing={2} sx={{ p: 2, bgcolor: '#FFFFFF' }}>
                  <TextField
                    label="标题"
                    value={formConfig.title}
                    onChange={(e) => setFormConfig({ ...formConfig, title: e.target.value })}
                    fullWidth
                    size="small"
                    placeholder="例如：2026 全国赛报名"
                  />
                  <TextField
                    label="简短说明（选填）"
                    value={formConfig.description || ''}
                    onChange={(e) => setFormConfig({ ...formConfig, description: e.target.value })}
                    fullWidth
                    size="small"
                    multiline
                    minRows={2}
                    placeholder="展示在标题下方"
                  />
                </Stack>
              </Paper>

              <Paper elevation={0} sx={{ borderRadius: 2, overflow: 'hidden' }}>
                <Box sx={{ px: 2, py: 1.25, bgcolor: '#F7F7F7', borderBottom: '1px solid #EDEDED' }}>
                  <Typography variant="caption" sx={{ color: '#888' }}>
                    人数与随评
                  </Typography>
                </Box>
                <Stack spacing={2} sx={{ p: 2, bgcolor: '#FFFFFF' }}>
                  <Stack direction="row" spacing={2}>
                    <TextField
                      label="每队至少人数"
                      type="number"
                      size="small"
                      value={formConfig.minTeamMembers}
                      onChange={(e) => {
                        const n = Number(e.target.value) || 1;
                        setFormConfig({
                          ...formConfig,
                          minTeamMembers: n,
                          fields: formConfig.fields.map((f) =>
                            f.type === 'team_members' ? { ...f, minTeamMembers: n } : f
                          ),
                        });
                      }}
                    />
                    <TextField
                      label="每队最多人数"
                      type="number"
                      size="small"
                      value={formConfig.maxTeamMembers}
                      onChange={(e) => {
                        const n = Number(e.target.value) || 1;
                        setFormConfig({
                          ...formConfig,
                          maxTeamMembers: n,
                          fields: formConfig.fields.map((f) =>
                            f.type === 'team_members' ? { ...f, maxTeamMembers: n } : f
                          ),
                        });
                      }}
                    />
                  </Stack>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={formConfig.allowJudgeSelection}
                        onChange={(_, c) => setFormConfig({ ...formConfig, allowJudgeSelection: c })}
                        sx={{
                          '& .MuiSwitch-switchBase.Mui-checked': { color: WX.green },
                          '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { backgroundColor: WX.green },
                        }}
                      />
                    }
                    label="开放「随队评委」说明栏"
                  />
                </Stack>
              </Paper>

              <Paper elevation={0} sx={{ borderRadius: 2, overflow: 'hidden' }}>
                <Box sx={{ px: 2, py: 1.25, bgcolor: '#F7F7F7', borderBottom: '1px solid #EDEDED' }}>
                  <Typography variant="caption" sx={{ color: '#888' }}>
                    公开页字段 · 是否必填
                  </Typography>
                </Box>
                <Stack spacing={0.5} sx={{ p: 2, bgcolor: '#FFFFFF' }}>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
                    关闭开关即为选填。队伍名称固定为必填。队员信息块、随队评委说明也可设必填（评委区块总开关在上方）。
                  </Typography>
                  {[...formConfig.fields]
                    .sort((a, b) => a.order - b.order)
                    .map((f: FormField) => {
                      const fixedRequired = f.id === 'team_name';
                      return (
                        <Stack
                          key={f.id}
                          direction="row"
                          alignItems="center"
                          justifyContent="space-between"
                          sx={{
                            py: 1,
                            px: 1,
                            borderRadius: 1,
                            bgcolor: '#FAFAFA',
                            border: '1px solid #EDEDED',
                          }}
                        >
                          <Stack direction="row" spacing={1} sx={{ pr: 1, flex: 1, minWidth: 0 }}>
                            <TextField
                              size="small"
                              label="字段名称"
                              value={f.label}
                              onChange={(event) => setFormConfig({
                                ...formConfig,
                                fields: formConfig.fields.map((item) =>
                                  item.id === f.id ? { ...item, label: event.target.value } : item
                                ),
                              })}
                              sx={{ flex: 1, minWidth: 115 }}
                            />
                            {!['team_name', 'team_members', 'judge_selection'].includes(f.id) && (
                              <FormControl size="small" sx={{ minWidth: 94 }}>
                                <InputLabel>类型</InputLabel>
                                <Select
                                  value={f.type}
                                  label="类型"
                                  onChange={(event) => setFormConfig({
                                    ...formConfig,
                                    fields: formConfig.fields.map((item) =>
                                      item.id === f.id
                                        ? { ...item, type: event.target.value as FormField['type'] }
                                        : item
                                    ),
                                  })}
                                >
                                  <MenuItem value="text">文字</MenuItem>
                                  <MenuItem value="textarea">多行</MenuItem>
                                  <MenuItem value="email">邮箱</MenuItem>
                                  <MenuItem value="phone">手机</MenuItem>
                                  <MenuItem value="number">数字</MenuItem>
                                  <MenuItem value="date">日期</MenuItem>
                                  <MenuItem value="checkbox">勾选</MenuItem>
                                </Select>
                              </FormControl>
                            )}
                          </Stack>
                          {fixedRequired ? (
                            <Chip size="small" label="必填" color="success" sx={{ height: 24 }} />
                          ) : (
                            <FormControlLabel
                              control={
                                <Switch
                                  size="small"
                                  checked={f.required}
                                  onChange={(_, c) =>
                                    setFormConfig({
                                      ...formConfig,
                                      fields: formConfig.fields.map((x) =>
                                        x.id === f.id ? { ...x, required: c } : x
                                      ),
                                    })
                                  }
                                  sx={{
                                    '& .MuiSwitch-switchBase.Mui-checked': { color: WX.green },
                                    '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': {
                                      backgroundColor: WX.green,
                                    },
                                  }}
                                />
                              }
                              label={<Typography variant="body2">{f.required ? '必填' : '选填'}</Typography>}
                              labelPlacement="start"
                              sx={{ mr: 0, ml: 0 }}
                            />
                          )}
                          {!['team_name', 'team_members', 'judge_selection'].includes(f.id) && (
                            <IconButton
                              size="small"
                              color="error"
                              onClick={() => setFormConfig({
                                ...formConfig,
                                fields: formConfig.fields.filter((item) => item.id !== f.id),
                              })}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          )}
                        </Stack>
                      );
                    })}
                  <Button
                    size="small"
                    startIcon={<AddIcon />}
                    onClick={() => {
                      const lastOrder = formConfig.fields.length
                        ? Math.max(...formConfig.fields.map((field) => field.order))
                        : 0;
                      const teamBlock = formConfig.fields.find((field) => field.type === 'team_members');
                      const insertOrder = teamBlock?.order ?? lastOrder + 1;
                      const nextFields = formConfig.fields.map((field) =>
                        field.order >= insertOrder ? { ...field, order: field.order + 1 } : field
                      );
                      nextFields.push({
                        id: `custom_${Date.now()}`,
                        label: '新问题',
                        type: 'text',
                        required: false,
                        order: insertOrder,
                      });
                      setFormConfig({ ...formConfig, fields: nextFields });
                    }}
                    sx={{ color: WX.green, textTransform: 'none', alignSelf: 'flex-start', mt: 1 }}
                  >
                    添加报名问题
                  </Button>
                </Stack>
              </Paper>

              <Paper elevation={0} sx={{ borderRadius: 2, overflow: 'hidden' }}>
                <Box sx={{ px: 2, py: 1.25, bgcolor: '#F7F7F7', borderBottom: '1px solid #EDEDED' }}>
                  <Typography variant="caption" sx={{ color: '#888' }}>
                    每位队员要填的信息
                  </Typography>
                </Box>
                <Stack spacing={1.5} sx={{ p: 2, bgcolor: '#FFFFFF' }}>
                  {(formConfig.memberInfoFields || [])
                    .slice()
                    .sort((a, b) => a.order - b.order)
                    .map((mf) => (
                      <Stack
                        key={mf.id}
                        direction={{ xs: 'column', sm: 'row' }}
                        spacing={1}
                        alignItems={{ sm: 'center' }}
                        sx={{
                          p: 1.5,
                          bgcolor: '#FAFAFA',
                          borderRadius: 1,
                          border: '1px solid #EDEDED',
                        }}
                      >
                        <TextField
                          label="显示名称"
                          value={mf.label}
                          size="small"
                          sx={{ flex: 1, minWidth: 120 }}
                          onChange={(e) => {
                            const list = [...(formConfig.memberInfoFields || [])];
                            const idx = list.findIndex((x) => x.id === mf.id);
                            if (idx >= 0) list[idx] = { ...list[idx], label: e.target.value };
                            setFormConfig({ ...formConfig, memberInfoFields: list });
                          }}
                        />
                        <TextField
                          label="占位提示"
                          value={mf.placeholder || ''}
                          size="small"
                          sx={{ flex: 1, minWidth: 100 }}
                          onChange={(e) => {
                            const list = [...(formConfig.memberInfoFields || [])];
                            const idx = list.findIndex((x) => x.id === mf.id);
                            if (idx >= 0) list[idx] = { ...list[idx], placeholder: e.target.value };
                            setFormConfig({ ...formConfig, memberInfoFields: list });
                          }}
                        />
                        <FormControl size="small" sx={{ minWidth: 100 }}>
                          <InputLabel>类型</InputLabel>
                          <Select
                            label="类型"
                            value={mf.type}
                            onChange={(e) => {
                              const list = [...(formConfig.memberInfoFields || [])];
                              const idx = list.findIndex((x) => x.id === mf.id);
                              if (idx >= 0)
                                list[idx] = { ...list[idx], type: e.target.value as MemberInfoField['type'] };
                              setFormConfig({ ...formConfig, memberInfoFields: list });
                            }}
                          >
                            <MenuItem value="text">文字</MenuItem>
                            <MenuItem value="phone">手机</MenuItem>
                            <MenuItem value="email">邮箱</MenuItem>
                            <MenuItem value="textarea">多行</MenuItem>
                          </Select>
                        </FormControl>
                        <FormControlLabel
                          control={
                            <Switch
                              size="small"
                              checked={mf.required}
                              onChange={(_, c) => {
                                const list = [...(formConfig.memberInfoFields || [])];
                                const idx = list.findIndex((x) => x.id === mf.id);
                                if (idx >= 0) list[idx] = { ...list[idx], required: c };
                                setFormConfig({ ...formConfig, memberInfoFields: list });
                              }}
                              sx={{
                                '& .MuiSwitch-switchBase.Mui-checked': { color: WX.green },
                                '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { backgroundColor: WX.green },
                              }}
                            />
                          }
                          label="必填"
                          sx={{ mr: 0, minWidth: 88 }}
                        />
                        <IconButton
                          size="small"
                          color="error"
                          onClick={() =>
                            setFormConfig({
                              ...formConfig,
                              memberInfoFields: (formConfig.memberInfoFields || []).filter((x) => x.id !== mf.id),
                            })
                          }
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Stack>
                    ))}
                  <Button
                    size="small"
                    startIcon={<AddIcon />}
                    onClick={() => {
                      const list = [...(formConfig.memberInfoFields || [])];
                      const order = list.length ? Math.max(...list.map((x) => x.order)) + 1 : 1;
                      list.push({
                        id: `mf_${Date.now()}`,
                        label: '新字段',
                        type: 'text',
                        required: false,
                        placeholder: '',
                        order,
                      });
                      setFormConfig({ ...formConfig, memberInfoFields: list });
                    }}
                    sx={{ color: WX.green, textTransform: 'none', alignSelf: 'flex-start' }}
                  >
                    添加队员信息项
                  </Button>
                </Stack>
              </Paper>

              <Paper elevation={0} sx={{ borderRadius: 2, overflow: 'hidden' }}>
                <Box sx={{ px: 2, py: 1.25, bgcolor: '#F7F7F7', borderBottom: '1px solid #EDEDED' }}>
                  <Typography variant="caption" sx={{ color: '#888' }}>
                    队内角色（统计用，可选）
                  </Typography>
                </Box>
                <Stack spacing={1.5} sx={{ p: 2, bgcolor: '#FFFFFF' }}>
                  {formConfig.teamMemberRoles.map((role, i) => (
                    <Stack key={role.id} direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                      <TextField
                        label="角色"
                        value={role.label}
                        size="small"
                        sx={{ flex: 1, minWidth: 120 }}
                        onChange={(e) => {
                          const r = [...formConfig.teamMemberRoles];
                          r[i] = { ...r[i], label: e.target.value };
                          setFormConfig({ ...formConfig, teamMemberRoles: r });
                        }}
                      />
                      <FormControl size="small" sx={{ minWidth: 88 }}>
                        <InputLabel>必选</InputLabel>
                        <Select
                          value={role.required ? 'y' : 'n'}
                          label="必选"
                          onChange={(e) => {
                            const r = [...formConfig.teamMemberRoles];
                            r[i] = { ...r[i], required: e.target.value === 'y' };
                            setFormConfig({ ...formConfig, teamMemberRoles: r });
                          }}
                        >
                          <MenuItem value="y">是</MenuItem>
                          <MenuItem value="n">否</MenuItem>
                        </Select>
                      </FormControl>
                      <TextField
                        label="上限"
                        type="number"
                        value={role.maxCount ?? ''}
                        size="small"
                        sx={{ width: 88 }}
                        onChange={(e) => {
                          const r = [...formConfig.teamMemberRoles];
                          r[i] = { ...r[i], maxCount: Number(e.target.value) || undefined };
                          setFormConfig({ ...formConfig, teamMemberRoles: r });
                        }}
                      />
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() =>
                          setFormConfig({
                            ...formConfig,
                            teamMemberRoles: formConfig.teamMemberRoles.filter((_, j) => j !== i),
                          })
                        }
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  ))}
                  <Button
                    size="small"
                    startIcon={<AddIcon />}
                    onClick={() =>
                      setFormConfig({
                        ...formConfig,
                        teamMemberRoles: [
                          ...formConfig.teamMemberRoles,
                          { id: `role_${Date.now()}`, label: '新角色', required: false, maxCount: 5 },
                        ],
                      })
                    }
                    sx={{ color: WX.green, textTransform: 'none' }}
                  >
                    添加角色
                  </Button>
                </Stack>
              </Paper>
            </Stack>
          )}
        </DialogContent>
        <DialogActions
          sx={{ bgcolor: '#FAFAFA', borderTop: '1px solid #EDEDED', px: 2, py: 1.5, gap: 1 }}
        >
          <Button onClick={() => setFormConfigDialog(false)} sx={{ textTransform: 'none' }}>
            取消
          </Button>
          <Button
            variant="contained"
            onClick={handleSaveFormConfig}
            sx={{ bgcolor: WX.green, '&:hover': { bgcolor: WX.greenDark }, textTransform: 'none', px: 3 }}
          >
            保存
          </Button>
        </DialogActions>
      </Dialog>

      {/* Experience Edit Dialog */}
      <Dialog open={experienceDialog} onClose={() => setExperienceDialog(false)} maxWidth="md" fullWidth>
        <DialogTitle>编辑经验 — {selectedMember?.name}</DialogTitle>
        <DialogContent>
          {selectedMember && (
            <TextField label="经验描述" value={selectedMember.experience || ''} fullWidth multiline rows={8}
              onChange={e => setSelectedMember({ ...selectedMember, experience: e.target.value })} sx={{ mt: 1 }} />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setExperienceDialog(false)}>取消</Button>
          <Button variant="contained" sx={{ bgcolor: WX.green, '&:hover': { bgcolor: WX.greenDark } }}
            onClick={() => { if (selectedMember) handleUpdateTeamMember(selectedMember.id, { experience: selectedMember.experience }); setExperienceDialog(false); }}>
            保存
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default AdminDashboard;
