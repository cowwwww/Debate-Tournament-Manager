import { isIndividualTournament, individualColumnSource, individualForm } from '../services/individualRegistration';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Box,
  Typography,
  TextField,
  Button,
  Alert,
  Stack,
  MenuItem,
  CircularProgress,
  IconButton,
  FormControlLabel,
  Switch,
} from '@mui/material';
import { Add as AddIcon, Close as CloseIcon } from '@mui/icons-material';
import {
  getFormConfig,
  getRegistrationFieldGroups,
  validateFormField,
  type FormConfig,
  type FormField,
  type MemberInfoField,
} from '../services/formConfigService';
import pb from '../services/pocketbase';
import { getTournamentById, type Tournament } from '../services/tournamentService';

const WX_BG = '#EDEDED';
const WX_GREEN = '#07C160';
const WX_CARD = '#FFFFFF';

function emptyMemberRow(fields: MemberInfoField[]): Record<string, string> {
  const row: Record<string, string> = {};
  fields.forEach((f) => {
    row[f.id] = '';
  });
  return row;
}

/** Map member column ids (member_school, etc.) to team_members scalar fields. */
function pickMemberRowScalars(row: Record<string, string>) {
  return {
    school: String(row.member_school ?? row.school ?? '').trim(),
    year: String(row.member_year ?? row.year ?? '').trim(),
    contact: String(row.member_phone ?? row.member_contact ?? row.contact ?? '').trim(),
    experience: String(row.member_experience ?? row.experience ?? '').trim(),
  };
}

/** Map common field ids to registration API shape. */
const REG_MAP: Record<string, 'teamName' | 'contact' | 'wechatId' | 'school' | 'experience' | 'notes'> = {
  team_name: 'teamName',
  contact_phone: 'contact',
  contact: 'contact',
  contact_wechat: 'wechatId',
  school: 'school',
  experience: 'experience',
  additional_notes: 'notes',
};

const RegisterTournament = () => {
  const { id: tournamentId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const requestId = useRef(crypto.randomUUID());
  const [config, setConfig] = useState<FormConfig | null>(null);
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [members, setMembers] = useState<Record<string, string>[]>([]);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [files, setFiles] = useState<Record<string, File>>({});
  const [success, setSuccess] = useState(false);
  /** 随队评委：与队员列一致 + 履历 */
  const [includeAccompanyingJudge, setIncludeAccompanyingJudge] = useState(false);
  const [judgeRow, setJudgeRow] = useState<Record<string, string>>({});
  const [judgeResume, setJudgeResume] = useState('');
  const [leaderCompeting, setLeaderCompeting] = useState(true);
  const [judgeCompeting, setJudgeCompeting] = useState(false);

  useEffect(() => {
    if (!tournamentId) return;
    let cancelled = false;
    (async () => {
      try {
        setLoadingConfig(true);
        setLoadError(null);
        const [c, tournamentRecord] = await Promise.all([
          getFormConfig(tournamentId),
          getTournamentById(tournamentId),
        ]);
        if (cancelled) return;
        if (!tournamentRecord) throw new Error('赛事不存在');
        requestId.current = crypto.randomUUID();
        setSuccess(false);
        setFiles({});
        setConfig(isIndividualTournament(tournamentRecord) ? individualForm(c) : c);
        setTournament(tournamentRecord);
        const init: Record<string, string> = {};
        c.fields.forEach((f) => {
          if (f.type === 'team_members') return;
          init[f.id] = '';
        });
        setValues(init);
        const cols = [...c.memberInfoFields].sort((a, b) => a.order - b.order);
        const min = isIndividualTournament(tournamentRecord) ? 1 : c.fields.find(f => f.type === 'team_members')?.minTeamMembers ?? c.minTeamMembers ?? 1;
        setMembers(Array.from({ length: min }, () => emptyMemberRow(cols)));
        setJudgeRow(emptyMemberRow(cols));
        setJudgeResume('');
        setIncludeAccompanyingJudge(false);
      } catch (e) {
        if (!cancelled) setLoadError((e as Error).message || '加载报名表失败');
      } finally {
        if (!cancelled) setLoadingConfig(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tournamentId]);

  const individual = isIndividualTournament(tournament);
  const resolvedMembers = individual && config ? [Object.fromEntries(config.memberInfoFields.map(col => {
    const source = individualColumnSource(col.id, config.fields);
    return [col.id, source ? values[source] || '' : members[0]?.[col.id] || ''];
  }))] : members;
  const visibleMemberCols = config?.memberInfoFields.filter(col => !individual || !individualColumnSource(col.id, config.fields)).sort((a, b) => a.order - b.order) || [];

  const sortedMemberCols = useMemo(() => {
    if (!config) return [];
    return [...config.memberInfoFields].sort((a, b) => a.order - b.order);
  }, [config]);

  const teamMembersField = useMemo(
    () => config?.fields.find((f) => f.type === 'team_members'),
    [config]
  );
  const minM = teamMembersField?.minTeamMembers ?? config?.minTeamMembers ?? 1;
  const maxM = teamMembersField?.maxTeamMembers ?? config?.maxTeamMembers ?? 20;

  const sortedFields = useMemo(() => {
    if (!config) return [];
    return [...config.fields]
      .filter((f) => f.id !== 'category')
      .sort((a, b) => a.order - b.order);
  }, [config]);

  const { standard: fieldsStandard, judge: fieldsJudge, team: fieldsTeamMembers } = useMemo(
    () => getRegistrationFieldGroups(config),
    [config]
  );
  const registrationClosedReason = useMemo(() => {
    if (!tournament) return null;
    if (config?.isActive === false || ['active', 'completed', 'closed'].includes(tournament.status)) return '本赛事报名已关闭';
    if (tournament.registrationDeadline) {
      const deadline = new Date(tournament.registrationDeadline).getTime();
      if (!Number.isNaN(deadline) && deadline < Date.now()) return '报名截止时间已过';
    }
    return null;
  }, [tournament, config]);

  const setField = (fieldId: string, v: string) => {
    setValues((prev) => ({ ...prev, [fieldId]: v }));
  };

  const setJudgeCell = (colId: string, v: string) => {
    setJudgeRow((prev) => ({ ...prev, [colId]: v }));
  };

  const setMemberCell = (row: number, colId: string, v: string) => {
    setMembers((prev) => {
      const next = prev.map((r) => ({ ...r }));
      if (!next[row]) next[row] = emptyMemberRow(sortedMemberCols);
      next[row] = { ...next[row], [colId]: v };
      return next;
    });
  };

  const addMemberRow = () => {
    if (members.length >= maxM) return;
    setMembers((prev) => [...prev, emptyMemberRow(sortedMemberCols)]);
  };

  const removeMemberRow = (idx: number) => {
    if (members.length <= minM) return;
    setMembers((prev) => prev.filter((_, i) => i !== idx));
  };

  const renderFieldInput = (f: FormField) => {
    const v = values[f.id] ?? '';
    const common = {
      fullWidth: true,
      size: 'small' as const,
      value: v,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => setField(f.id, e.target.value),
      placeholder: f.placeholder,
      required: f.required,
    };

    switch (f.type) {
      case 'select':
        return (
          <TextField select {...common} label={f.label}>
            {(f.options || []).map((opt) => (
              <MenuItem key={opt} value={opt}>
                {opt}
              </MenuItem>
            ))}
          </TextField>
        );
      case 'textarea':
        return <TextField {...common} label={f.label} multiline minRows={3} />;
      case 'email':
        return <TextField {...common} label={f.label} type="email" />;
      case 'phone':
      case 'number':
        return <TextField {...common} label={f.label} type={f.type === 'number' ? 'number' : 'tel'} />;
      case 'date':
        return <TextField {...common} label={f.label} type="date" InputLabelProps={{ shrink: true }} />;
      case 'checkbox':
        return (
          <TextField
            select
            {...common}
            label={f.label}
            value={v || 'no'}
            onChange={(e) => setField(f.id, e.target.value === 'yes' ? 'yes' : '')}
          >
            <MenuItem value="no">否</MenuItem>
            <MenuItem value="yes">是</MenuItem>
          </TextField>
        );
      case 'file':
        return <TextField type="file" label={f.label} fullWidth size="small" required={f.required}
          InputLabelProps={{ shrink: true }} inputProps={{ accept: f.accept || '.jpg,.jpeg,.png,.pdf,.doc,.docx,.txt' }}
          helperText="每份最多 2 MB，仅组委可查看" onChange={event => {
            const input = event.target as HTMLInputElement;
            const file = input.files?.[0];
            if (file && file.size > 2 * 1024 * 1024) { setError('附件不能超过 2 MB'); input.value = ''; }
            setFiles(previous => {
              const next = { ...previous };
              if (file && input.value) next[f.id] = file; else delete next[f.id];
              return next;
            });
          }} />;
      default:
        return <TextField {...common} label={f.label} />;
    }
  };

  const validate = (): string | null => {
    if (!config || !tournamentId) return '无效页面';
    for (const f of sortedFields) {
      if (f.type === 'team_members') continue;
      if (f.id === 'category') continue;
      if (f.type === 'judge_selection') continue;
      const err = validateFormField(f, f.type === 'file' ? files[f.id]?.name : values[f.id]);
      if (err) return err;
    }
    for (let i = 0; i < resolvedMembers.length; i++) {
      for (const col of sortedMemberCols) {
        if (!col.required) continue;
        const cell = resolvedMembers[i]?.[col.id] ?? '';
        if (!String(cell).trim()) {
          return `${individual ? '参赛者' : `第 ${i + 1} 位队员`}：请填写「${col.label}」`;
        }
      }
    }
    for (let i = 0; i < resolvedMembers.length; i++) {
      for (const col of sortedMemberCols) {
        const cell = String(resolvedMembers[i]?.[col.id] ?? '').trim();
        if (!cell || (col.type !== 'phone' && col.type !== 'email')) continue;
        const err = validateFormField(
          {
            id: col.id,
            type: col.type,
            label: col.label,
            required: col.required,
            order: col.order,
          },
          cell
        );
        if (err) return `第 ${i + 1} 位队员：${err}`;
      }
    }
    if (config.allowJudgeSelection && includeAccompanyingJudge) {
      for (const col of sortedMemberCols) {
        if (!col.required) continue;
        const cell = judgeRow[col.id] ?? '';
        if (!String(cell).trim()) {
          return `随队评委：请填写「${col.label}」（与队员信息列一致）`;
        }
      }
      for (const col of sortedMemberCols) {
        const cell = String(judgeRow[col.id] ?? '').trim();
        if (!cell || (col.type !== 'phone' && col.type !== 'email')) continue;
        const err = validateFormField(
          { id: col.id, type: col.type, label: col.label, required: col.required, order: col.order },
          cell
        );
        if (err) return `随队评委：${err}`;
      }
      if (!String(judgeResume).trim()) {
        return '随队评委：请填写履历';
      }
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tournamentId || !config || submitting || success) return;
    if (registrationClosedReason) {
      setError(registrationClosedReason);
      return;
    }
    const vErr = validate();
    if (vErr) {
      setError(vErr);
      return;
    }
    try {
      setSubmitting(true);
      setError(null);

      const mapped: Partial<Record<'teamName' | 'contact' | 'wechatId' | 'school' | 'experience' | 'notes', string>> = {};
      sortedFields.forEach((f) => {
        if (f.type === 'team_members' || f.type === 'judge_selection') return;
        if (f.id === 'category') return;
        const key = REG_MAP[f.id];
        const val = values[f.id] ?? '';
        if (key) mapped[key] = val;
      });
      const teamName = (mapped.teamName || values.team_name || '').trim();
      const finalTeamName = (individual ? String(resolvedMembers[0]?.member_name || '') : teamName) || teamName || '未命名队伍';

      const memberRowLabel = (row: Record<string, string>, idx: number) => {
        const direct = String(row.member_name || row.name || '').trim();
        if (direct) return direct;
        const any = Object.values(row).find((x) => String(x || '').trim());
        if (any) return String(any).trim();
        return `${finalTeamName} · 队员${idx + 1}`;
      };



      const detailBlob: Record<string, unknown> = {
        members: resolvedMembers,
        leaderCompeting: individual || leaderCompeting,
        otherFieldValues: Object.fromEntries(
          sortedFields
            .filter(
              (f) =>
                !REG_MAP[f.id] && f.id !== 'category' && f.type !== 'team_members' && f.type !== 'judge_selection'
            )
            .map((f) => [f.id, values[f.id]])
        ),
      };
      if (config.allowJudgeSelection && includeAccompanyingJudge) {
        detailBlob.accompanyingJudge = {
          columns: judgeRow,
          resume: judgeResume.trim(),
          isCompeting: !individual && judgeCompeting,
        };
      }
      const attachments = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([id, file]) => {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',')[1]);
          reader.onerror = () => reject(new Error('读取报名附件失败'));
          reader.readAsDataURL(file);
        });
        return [id, { filename: file.name, base64 }];
      })));
      await pb.send(`/api/tournaments/${tournamentId}/register`, {
        method: 'POST',
        body: { ...mapped, values, files: attachments, teamName: finalTeamName, requestId: requestId.current, detail: detailBlob,
          members: resolvedMembers.map((row, index) => ({
            name: memberRowLabel(row, index), ...pickMemberRowScalars(row),
          })),
        },
      });

      setSuccess(true);
      setTimeout(() => navigate(`/tournaments/${tournamentId}`), 900);
    } catch (err) {
      setError((err as Error).message || '报名失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  if (!tournamentId) {
    return (
      <Box sx={{ p: 3, bgcolor: WX_BG, minHeight: '100vh' }}>
        <Alert severity="error">缺少赛事 ID</Alert>
      </Box>
    );
  }

  if (loadingConfig) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '50vh', bgcolor: WX_BG }}>
        <CircularProgress sx={{ color: WX_GREEN }} size={40} />
      </Box>
    );
  }

  if (loadError || !config) {
    return (
      <Box sx={{ p: 2, bgcolor: WX_BG, minHeight: '100vh' }}>
        <Alert severity="error">{loadError || '无法加载表单'}</Alert>
      </Box>
    );
  }

  return (
    <Box sx={{ bgcolor: WX_BG, minHeight: '100vh', py: 2, px: 2, pb: 4 }}>
      <Box
        component="form"
        onSubmit={handleSubmit}
        sx={{
          maxWidth: 520,
          mx: 'auto',
          bgcolor: WX_CARD,
          borderRadius: '8px',
          overflow: 'hidden',
          border: '1px solid #E5E5E5',
        }}
      >
        <Box sx={{ px: 2.5, py: 2, borderBottom: `1px solid ${WX_BG}`, bgcolor: '#FAFAFA' }}>
          <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#191919' }}>
            {tournament?.title || config.title}
          </Typography>
          {config.description ? (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, lineHeight: 1.5 }}>
              {individual ? config.description.replace('团队信息和成员信息', '个人参赛信息') : config.description}
            </Typography>
          ) : null}
        </Box>

        <Stack spacing={0} sx={{ px: 0 }}>
          {error && (
            <Alert severity="error" sx={{ m: 2, borderRadius: 1 }}>
              {error}
            </Alert>
          )}
          {registrationClosedReason && (
            <Alert severity="warning" sx={{ m: 2, borderRadius: 1 }}>
              {registrationClosedReason}
            </Alert>
          )}
          {success && (
            <Alert severity="success" sx={{ m: 2, borderRadius: 1 }}>
              报名成功，正在跳转…
            </Alert>
          )}

          {fieldsStandard.map((f) => (
            <Box key={f.id} sx={{ px: 2, py: 1.5, borderBottom: `1px solid ${WX_BG}` }}>
              {renderFieldInput(f)}
            </Box>
          ))}

          {fieldsJudge.map((f) => {
            if (!config.allowJudgeSelection) return null;
            return (
              <Box key={f.id} sx={{ px: 2, py: 1.5, borderBottom: `1px solid ${WX_BG}` }}>
                <Typography sx={{ fontSize: 14, fontWeight: 600, mb: 1 }}>{f.label}</Typography>
                {!individual && f.helpText ? (
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
                    {f.helpText}
                  </Typography>
                ) : null}
                <FormControlLabel
                  control={
                    <Switch
                      checked={includeAccompanyingJudge}
                      onChange={(_, c) => setIncludeAccompanyingJudge(c)}
                      color="success"
                    />
                  }
                  label="填写随队评委资料"
                  sx={{ mb: 1, display: 'block' }}
                />
                {includeAccompanyingJudge ? (
                  <>
                    {!individual && <FormControlLabel control={<Switch checked={judgeCompeting}
                      onChange={(_, checked) => setJudgeCompeting(checked)} color="success" />}
                      label={judgeCompeting ? '随评参赛' : '随评不参赛'} />}
                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
                      请填写与队员信息<strong>相同栏目</strong>；另需填写<strong>履历</strong>。
                    </Typography>
                    <Stack spacing={1} sx={{ mb: 1.5 }}>
                      {sortedMemberCols.map((col) => (
                        <TextField
                          key={col.id}
                          size="small"
                          fullWidth
                          label={`随评 · ${col.label}${col.required ? ' *' : ''}`}
                          placeholder={col.placeholder}
                          type={col.type === 'email' ? 'email' : col.type === 'phone' ? 'tel' : 'text'}
                          multiline={col.type === 'textarea'}
                          minRows={col.type === 'textarea' ? 2 : undefined}
                          value={judgeRow[col.id] ?? ''}
                          onChange={(e) => setJudgeCell(col.id, e.target.value)}
                        />
                      ))}
                    </Stack>
                    <TextField
                      size="small"
                      fullWidth
                      required
                      label="随评履历 *"
                      placeholder="评赛经历、履历说明等"
                      multiline
                      minRows={3}
                      value={judgeResume}
                      onChange={(e) => setJudgeResume(e.target.value)}
                    />
                  </>
                ) : null}
              </Box>
            );
          })}

          {(!individual || visibleMemberCols.length > 0) && fieldsTeamMembers.map((f) => (
            <Box key={f.id} sx={{ px: 2, py: 1.5, borderBottom: `1px solid ${WX_BG}` }}>
              <Typography sx={{ fontSize: 14, fontWeight: 600, color: '#191919', mb: 1 }}>
                {individual ? '补充个人信息' : f.label}
                {(individual ? visibleMemberCols.some(col => col.required) : f.required) ? <Typography component="span" color="error"> *</Typography> : null}
              </Typography>
              {!individual && f.helpText ? (
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
                  {f.helpText}
                </Typography>
              ) : null}
              <Stack spacing={1.5}>
                {members.map((row, ri) => (
                  <Box
                    key={ri}
                    sx={{
                      p: 1.5,
                      bgcolor: '#FAFAFA',
                      borderRadius: 1,
                      border: '1px solid #E5E5E5',
                      position: 'relative',
                    }}
                  >
                    <Typography variant="caption" color="text.secondary" sx={{ mb: 0.75, display: 'block' }}>
                      {individual ? '参赛者' : ri === 0 ? '队长 / 领队' : `队员 ${ri + 1}`}
                    </Typography>
                    {!individual && ri === 0 && <FormControlLabel control={<Switch checked={leaderCompeting}
                      onChange={(_, checked) => setLeaderCompeting(checked)} color="success" />}
                      label={leaderCompeting ? '队长参赛' : '队长不参赛'} />}
                    {members.length > minM && (
                      <IconButton
                        size="small"
                        onClick={() => removeMemberRow(ri)}
                        sx={{ position: 'absolute', top: 4, right: 4, color: '#999' }}
                      >
                        <CloseIcon fontSize="small" />
                      </IconButton>
                    )}
                    <Stack spacing={1}>
                      {visibleMemberCols.map((col) => (
                        <TextField
                          key={col.id}
                          size="small"
                          fullWidth
                          label={col.label + (col.required ? ' *' : '')}
                          placeholder={col.placeholder}
                          type={col.type === 'email' ? 'email' : col.type === 'phone' ? 'tel' : 'text'}
                          multiline={col.type === 'textarea'}
                          minRows={col.type === 'textarea' ? 2 : undefined}
                          value={row[col.id] ?? ''}
                          onChange={(e) => setMemberCell(ri, col.id, e.target.value)}
                        />
                      ))}
                    </Stack>
                  </Box>
                ))}
              </Stack>
              {members.length < maxM && (
                <Button
                  type="button"
                  size="small"
                  startIcon={<AddIcon />}
                  onClick={addMemberRow}
                  sx={{ mt: 1, color: WX_GREEN, textTransform: 'none' }}
                >
                  添加队员
                </Button>
              )}
            </Box>
          ))}
        </Stack>

        <Box sx={{ p: 2, bgcolor: WX_CARD }}>
          <Button
            type="submit"
            fullWidth
            variant="contained"
            disabled={submitting || success || Boolean(registrationClosedReason)}
            sx={{
              bgcolor: WX_GREEN,
              py: 1.25,
              fontWeight: 600,
              fontSize: 16,
              textTransform: 'none',
              boxShadow: 'none',
              '&:hover': { bgcolor: '#06AD56', boxShadow: 'none' },
            }}
          >
            {submitting ? '提交中…' : '提交报名'}
          </Button>
        </Box>
      </Box>
    </Box>
  );
};

export default RegisterTournament;
