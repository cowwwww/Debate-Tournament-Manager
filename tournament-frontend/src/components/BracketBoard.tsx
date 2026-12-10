import { Box, ButtonBase, Paper, Typography } from '@mui/material';

export interface BoardGame { a: string; b: string; id?: string; result?: string; code?: string }
export interface BoardRound { title: string; games: BoardGame[] }

export function eliminationPreview(teams: string[]): BoardRound[] {
  if (teams.length < 2) return [];
  const size = 2 ** Math.ceil(Math.log2(teams.length));
  let cursor = 0;
  let games = Array.from({length: size / 2}, (_, i) => ({
    a: teams[cursor++], b: i < size - teams.length ? '轮空' : teams[cursor++],
  }));
  const rounds: BoardRound[] = [];
  while (games.length) {
    const n = rounds.length + 1;
    rounds.push({ title: '第' + n + '轮', games });
    const source = (i: number) => games[i].b === '轮空' ? games[i].a : '第' + n + '轮 · 场' + (i + 1) + '胜方';
    games = Array.from({length: Math.floor(games.length / 2)}, (_, i) => ({a: source(i * 2), b: source(i * 2 + 1)}));
  }
  return rounds;
}

export default function BracketBoard({rounds, edit}: {rounds: BoardRound[]; edit?: (id: string) => void}) {
  return <Box aria-label="按轮次排列的对阵图" sx={{display:'flex', gap:2, overflowX:'auto', pb:1}}>
    {rounds.map((round, ri) => <Box key={ri} sx={{minWidth:200, maxWidth:280, display:'flex', flexDirection:'column'}}>
      <Typography variant="subtitle2">{round.title}</Typography>
      <Box sx={{flex:1, display:'flex', flexDirection:'column', justifyContent:'space-around', gap:1}}>
        {round.games.map((g,i) => {
          const card = <Paper variant="outlined" sx={{p:1.5, width:'100%', textAlign:'left'}}>
            <Typography variant="caption">{g.code || '场' + (i+1)}{g.result && ' · ' + g.result}</Typography>
            <Typography>正方{'\u3000'}{g.a}</Typography><Typography>反方{'\u3000'}{g.b}</Typography>
          </Paper>;
          return edit && g.id ? <ButtonBase key={g.id} onClick={() => edit(g.id!)}>{card}</ButtonBase> : <Box key={i}>{card}</Box>;
        })}
      </Box>
    </Box>)}
  </Box>;
}
