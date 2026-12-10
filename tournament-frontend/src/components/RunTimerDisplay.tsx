import { Box, Typography } from '@mui/material';

const formatTime = (seconds: number) => {
  const value = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(value / 60).toString().padStart(2, '0')}:${(value % 60).toString().padStart(2, '0')}`;
};

export default function RunTimerDisplay({ label, remainingSeconds, secondarySeconds = 0, dual = false, activeSide = 'A', textColor = 'inherit', activeColor = '#07c160' }: {
  label: string; remainingSeconds: number; secondarySeconds?: number; dual?: boolean;
  activeSide?: 'A' | 'B'; textColor?: string; activeColor?: string;
}) {
  return <Box sx={{ width: '100%', position: 'relative', zIndex: 1, textAlign: 'center', containerType: 'inline-size', color: textColor }}>
    <Typography component="h2" sx={{ fontWeight: 500, lineHeight: 1.5, mb: 1, letterSpacing: '.02em', fontSize: 'clamp(1.25rem, 3cqw, 2.2rem)'  }}>{label}</Typography>
    <Box sx={{ display: 'flex', justifyContent: 'center', gap: '4%', py: 2 }}>
      {(dual ? ['A', 'B'] as const : ['A'] as const).map(side => <Box key={side} sx={{ minWidth: 0 }}>
        {dual && <Typography sx={{ fontSize: 'clamp(1rem, 4cqw, 2.5rem)', mb: 1 }}>{side === 'A' ? '正方' : '反方'}{side === activeSide ? ' · 计时中' : ''}</Typography>}
        <Typography component="div" sx={{ fontWeight: 500, lineHeight: 1.05, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.06em', fontSize: dual ? 'clamp(2rem, 16cqw, 8rem)' : 'clamp(4rem, 21cqw, 11rem)', color: dual && side === activeSide ? activeColor : textColor }}>
          {formatTime(side === 'A' ? remainingSeconds : secondarySeconds)}
        </Typography>
      </Box>)}
    </Box>
  </Box>;
}
