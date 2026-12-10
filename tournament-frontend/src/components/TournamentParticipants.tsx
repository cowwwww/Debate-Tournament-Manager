import { Box, Chip, Stack, Typography } from '@mui/material';
import type { Registration } from '../services/registrationService';
import { teamMemberRoleLabel, type TeamMember } from '../services/teamMemberService';
export default function TournamentParticipants({ registrations, members, individual }: { registrations: Registration[]; members: TeamMember[]; individual: boolean }) {
  return <Box>
    <Stack direction="row" alignItems="baseline" justifyContent="space-between" sx={{ mb: 3 }}><Typography variant="h5" fontWeight={600}>{individual ? '参赛选手' : '参赛队伍'}</Typography><Typography color="text.secondary" variant="body2">{registrations.length} {individual ? '位选手' : '支队伍'}</Typography></Stack>
    {!registrations.length && <Typography color="text.secondary">报名名单陆续更新中</Typography>}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: '1fr 1fr 1fr' }, gap: 2 }}>
      {registrations.map((registration, i) => {
        const people = members.filter(p => p.registrationId === registration.id);
        const competitor = people.find(p => p.isCompeting);
        return <Box key={registration.id} sx={{ border: '1px solid #e6e8e6', borderRadius: 2, p: 3, bgcolor: '#fff' }}>
          <Typography sx={{ fontSize: 11, color: '#989e99', letterSpacing: '.15em', mb: 2 }}>{individual ? 'DEBATER' : 'TEAM'} / {String(i + 1).padStart(2, '0')}</Typography>
          <Stack direction="row" spacing={2} alignItems="center"><Box sx={{ width: 42, height: 42, bgcolor: '#f2f5f2', borderRadius: '50%', display: 'grid', placeItems: 'center', fontFamily: 'serif', fontSize: 21 }}>{registration.teamName.slice(0, 1)}</Box><Box sx={{ minWidth: 0 }}><Typography variant="h6" sx={{ lineHeight: 1.5, overflowWrap: 'anywhere' }}>{registration.teamName}</Typography>{individual && <Typography variant="body2" color="text.secondary">{[competitor?.school || registration.school, competitor?.year].filter(Boolean).join(' · ') || '个人赛选手'}</Typography>}</Box></Stack>
          {!individual && <Stack sx={{ mt: 2.5 }} spacing={1.5}>{people.map(p => <Stack key={p.id} direction="row" justifyContent="space-between" gap={1}><Box><Typography variant="body2">{p.name}</Typography>{p.school && <Typography variant="caption" color="text.secondary">{p.school}</Typography>}</Box><Typography variant="caption" color="text.secondary">{teamMemberRoleLabel(p)}</Typography></Stack>)}</Stack>}
          {registration.needsAccompanyingJudge && <Chip sx={{ mt: 2 }} size="small" label="需要代请评委" variant="outlined" />}
        </Box>;
      })}
    </Box>
  </Box>;
}
