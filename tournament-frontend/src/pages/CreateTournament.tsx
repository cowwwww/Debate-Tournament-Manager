import React, { useState } from 'react';
import {
  Typography,
  TextField,
  Button,
  Box,
  Alert,
  Chip,
  Stack,
  Divider,
  Paper,
  Grid,
  InputBase,
} from '@mui/material';
import { Check as CheckIcon } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { createTournament } from '../services/tournamentService';

interface TournamentFormData {
  title: string;
  description: string;
  type: string;
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  location: string;
  teamSize: string;
  price: string;
  maxTeams: string;
  requirements: string;
  contactEmail: string;
  organizer: string;
  award: string;
}

interface CreateTournamentProps {
  embedded?: boolean;
  onSuccess?: (id: string) => void;
}

const tournamentTypes = [
  { value: '辩论赛', label: '辩论赛' },
  { value: '英国议会制', label: '英国议会制' },
  { value: '亚洲议会制', label: '亚洲议会制' },
  { value: '政策辩论', label: '政策辩论' },
  { value: '校际邀请赛', label: '校际邀请赛' },
];

const CreateTournament: React.FC<CreateTournamentProps> = ({ embedded, onSuccess }) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const [formData, setFormData] = useState<TournamentFormData>({
    title: '',
    description: '',
    type: '辩论赛',
    startDate: '',
    endDate: '',
    registrationDeadline: '',
    location: '',
    teamSize: '4',
    price: '0',
    maxTeams: '16',
    requirements: '',
    contactEmail: '',
    organizer: '',
    award: '',
  });

  const handleInputChange = (field: keyof TournamentFormData, value: string) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleSubmit = async () => {
    if (Number(formData.price) < 0 || !Number.isFinite(Number(formData.price)) || !Number.isInteger(Number(formData.teamSize)) || Number(formData.teamSize) < 1 || !Number.isInteger(Number(formData.maxTeams)) || Number(formData.maxTeams) < 2) {
      setError('请填写有效的报名费、每队人数和至少两个名额'); return;
    }
    if (!formData.title.trim()) {
      setError('请输入赛事名称');
      return;
    }
    if (formData.startDate && formData.endDate && new Date(formData.endDate) < new Date(formData.startDate)) {
      setError('结束时间不能早于开始时间');
      return;
    }
    if (formData.registrationDeadline && formData.startDate
      && new Date(formData.registrationDeadline) > new Date(formData.startDate)) {
      setError('报名截止时间不能晚于赛事开始时间');
      return;
    }
    try {
      setLoading(true);
      setError(null);

      const tournamentData = {
        name: formData.title,
        title: formData.title,
        description: formData.description,
        type: formData.type,
        startDate: formData.startDate,
        endDate: formData.endDate,
        registrationDeadline: formData.registrationDeadline,
        date: formData.startDate,
        location: formData.location || '线上',
        status: 'registration_open',
        teamsize: formData.teamSize,
        price: Number(formData.price) || 0,
        organizer: formData.organizer,
        contact: formData.contactEmail,
        category: formData.type,
        image: '',
        totalTeams: parseInt(formData.maxTeams) || 0,
        playersPerTeam: parseInt(formData.teamSize) || 1,
        participationRequirements: formData.requirements,
        award: formData.award,
        scoringConfig: [
          { key: 'argument', label: '论证', max: 10, weight: 1 },
          { key: 'rebuttal', label: '反驳', max: 10, weight: 1 },
          { key: 'delivery', label: '表达', max: 10, weight: 1 },
        ],
      };

      const result = await createTournament(tournamentData);

      if (onSuccess) {
        onSuccess(result.id);
      } else if (embedded) {
        window.location.reload();
      } else {
        navigate(`/organizer/tournaments/${result.id}/registrations`);
      }
    } catch (err) {
      console.error('Create tournament error:', err);
      const msg = err instanceof Error ? err.message : '未知错误';
      setError(`发布失败: ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ width: '100%', maxWidth: embedded ? 'none' : 800, mx: 'auto', py: embedded ? 0 : 4, px: embedded ? 0 : 2 }}>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {/* Action Header */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 4 }}>
        <Typography variant="h5" sx={{ fontWeight: 700, color: '#191919' }}>
          创建新赛事
        </Typography>
        <Button
          variant="contained"
          startIcon={<CheckIcon />}
          onClick={handleSubmit}
          disabled={loading || !formData.title}
          sx={{
            bgcolor: '#07C160',
            boxShadow: 'none',
            '&:hover': { bgcolor: '#06AD56', boxShadow: 'none' },
            px: 3,
            py: 1,
            fontWeight: 600
          }}
        >
          {loading ? '发布中...' : '发布赛事'}
        </Button>
      </Box>

      {/* Main Detail Document Layout */}
      <Paper sx={{ p: 4, borderRadius: 0, boxShadow: 'none', bgcolor: '#FFFFFF', border: '1px solid #E5E5E5' }}>

        {/* Title & Type */}
        <Box sx={{ mb: 4 }}>
          <InputBase
            fullWidth
            placeholder="输入赛事名称..."
            value={formData.title}
            onChange={(e) => handleInputChange('title', e.target.value)}
            sx={{ fontSize: '2rem', fontWeight: 700, color: '#191919', mb: 2 }}
          />
          <Stack direction="row" spacing={1} sx={{ mb: 1 }}>
            {tournamentTypes.map(type => (
              <Chip
                key={type.value}
                label={type.label}
                onClick={() => handleInputChange('type', type.value)}
                sx={{
                  bgcolor: formData.type === type.value ? '#edf9f2' : '#f5f5f5',
                  color: formData.type === type.value ? '#07C160' : '#8c8c8c',
                  fontWeight: formData.type === type.value ? 600 : 400,
                  border: formData.type === type.value ? '1px solid #07C160' : '1px solid transparent'
                }}
              />
            ))}
          </Stack>
        </Box>

        <Stack spacing={4}>
          {/* Description */}
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 2, color: '#191919' }}>赛事简介</Typography>
            <TextField
              fullWidth
              multiline
              minRows={3}
              placeholder="在这里输入赛事详细介绍..."
              variant="standard"
              value={formData.description}
              onChange={(e) => handleInputChange('description', e.target.value)}
              InputProps={{ disableUnderline: true, sx: { fontSize: '1rem', lineHeight: 1.6 } }}
              sx={{ bgcolor: '#fafafa', p: 2, borderRadius: 1 }}
            />
          </Box>

          <Divider />

          {/* Grid Information */}
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 3, color: '#191919' }}>基础信息</Typography>
            <Grid container spacing={4}>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="主办方"
                  variant="standard"
                  value={formData.organizer}
                  onChange={(e) => handleInputChange('organizer', e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="举办地点"
                  variant="standard"
                  placeholder="如：线上、悉尼大学等"
                  value={formData.location}
                  onChange={(e) => handleInputChange('location', e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  type="datetime-local"
                  label="开始时间"
                  variant="standard"
                  InputLabelProps={{ shrink: true }}
                  value={formData.startDate}
                  onChange={(e) => handleInputChange('startDate', e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  type="datetime-local"
                  label="结束时间"
                  variant="standard"
                  InputLabelProps={{ shrink: true }}
                  value={formData.endDate}
                  onChange={(e) => handleInputChange('endDate', e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  type="datetime-local"
                  label="报名截止时间"
                  variant="standard"
                  InputLabelProps={{ shrink: true }}
                  value={formData.registrationDeadline}
                  onChange={(e) => handleInputChange('registrationDeadline', e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  type="number"
                  label="报名费用 (¥)"
                  variant="standard"
                  value={formData.price}
                  onChange={(e) => handleInputChange('price', e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  type="number"
                  label="队伍上限 (支)"
                  variant="standard"
                  value={formData.maxTeams}
                  onChange={(e) => handleInputChange('maxTeams', e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  type="number"
                  label="每队人数"
                  variant="standard"
                  value={formData.teamSize}
                  onChange={(e) => handleInputChange('teamSize', e.target.value)}
                />
              </Grid>
            </Grid>
          </Box>

          <Divider />

          {/* Optional Sections */}
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 2, color: '#191919' }}>奖金设置</Typography>
            <TextField
              fullWidth
              multiline
              minRows={2}
              placeholder="输入奖金分配详情 (选填)..."
              variant="standard"
              value={formData.award}
              onChange={(e) => handleInputChange('award', e.target.value)}
            />
          </Box>

          <Box>
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 2, color: '#191919' }}>参赛要求</Typography>
            <TextField
              fullWidth
              multiline
              minRows={2}
              placeholder="输入队伍或选手必须满足的条件 (选填)..."
              variant="standard"
              value={formData.requirements}
              onChange={(e) => handleInputChange('requirements', e.target.value)}
            />
          </Box>

          <Box>
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 2, color: '#191919' }}>联系方式</Typography>
            <TextField
              fullWidth
              placeholder="输入客服微信、负责人邮箱或电话 (选填)..."
              variant="standard"
              value={formData.contactEmail}
              onChange={(e) => handleInputChange('contactEmail', e.target.value)}
            />
          </Box>
        </Stack>
      </Paper>
    </Box>
  );
};

export default CreateTournament;
