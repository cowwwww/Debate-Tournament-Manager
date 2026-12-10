import { Box } from '@mui/material';

export default function DebateBackdrop() {
  return <Box aria-hidden="true" sx={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 0,
    backgroundImage: 'radial-gradient(ellipse at center, rgba(255,255,255,.92) 0%, rgba(255,255,255,.68) 28%, rgba(255,255,255,.12) 78%), url("/images/debate-hall.png")',
    backgroundSize: 'cover', backgroundPosition: 'center', opacity: .8 }} />;
}
