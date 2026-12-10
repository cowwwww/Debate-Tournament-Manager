import type { ReactNode } from 'react';
import { Box, AppBar, Toolbar, Typography, Button, Avatar, Chip, Menu, MenuItem } from '@mui/material';
import { Link as RouterLink, useNavigate, useLocation } from 'react-router-dom';
import { useState, useEffect } from 'react';
import logo from '../../assets/logo.png';
import pb from '../../services/pocketbase';
import { hasAdminAccess } from '../../services/accessService';

interface LayoutProps {
  children: ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const navigate = useNavigate();
  const home = useLocation().pathname === '/';
  const [currentUser, setCurrentUser] = useState(pb.authStore.model);
  const [resourceAnchorEl, setResourceAnchorEl] = useState<null | HTMLElement>(null);
  const [timerAnchorEl, setTimerAnchorEl] = useState<null | HTMLElement>(null);

  useEffect(() => {
    const unsubscribe = pb.authStore.onChange((_token, model) => {
      setCurrentUser(model);
    });
    return () => { unsubscribe(); };
  }, []);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      {/* AppBar always rendered */}
      <AppBar position="static" sx={{ bgcolor: home ? '#ffffff' : '#ffffff', color: '#252822', boxShadow: 'none', borderBottom: '1px solid #e7ebe8' }}>
        <Toolbar sx={{ width: '100%', maxWidth: 1200, mx: 'auto', boxSizing: 'border-box', flexWrap: 'wrap', rowGap: 1, py: 1.5, '& .MuiButton-root': { fontSize: 13, fontWeight: 400 } }}>
        <img src={logo} alt="Logo" style={{ width: 30, height: 30 }} />
          <Typography
            variant="h5"
            component={RouterLink}
            to="/"
            
            sx={{ 
              flexGrow: 1, 
              textDecoration: 'none', 
              color: 'inherit', 
              fontWeight: 'bold',
              display: 'flex',
              alignItems: 'center',
              gap: 2
            }}
          >
            ADA辩论

          </Typography>

          <Button color="inherit" onClick={() => { navigate('/'); }} sx={{ color: 'inherit' }}>
            赛事中心
          </Button>

          <Button color="inherit" onClick={(event) => setResourceAnchorEl(event.currentTarget)} sx={{ color: 'inherit' }}>
            资源中心
          </Button>
          <Menu
            anchorEl={resourceAnchorEl}
            open={Boolean(resourceAnchorEl)}
            onClose={() => setResourceAnchorEl(null)}
          >
            <MenuItem onClick={() => { navigate('/resources'); setResourceAnchorEl(null); }}>
              辩论资源
            </MenuItem>
            <MenuItem onClick={() => { navigate('/judge'); setResourceAnchorEl(null); }}>
              评委库
            </MenuItem>
            <MenuItem onClick={() => { navigate('/topics'); setResourceAnchorEl(null); }}>
              辩题库
            </MenuItem>
          </Menu>

          <Button color="inherit" onClick={(event) => setTimerAnchorEl(event.currentTarget)} sx={{ color: 'inherit' }}>
            计时器
          </Button>
          <Menu
            anchorEl={timerAnchorEl}
            open={Boolean(timerAnchorEl)}
            onClose={() => setTimerAnchorEl(null)}
          >
            <MenuItem onClick={() => { navigate('/projects'); setTimerAnchorEl(null); }}>
              计时器中心
            </MenuItem>
            <MenuItem onClick={() => { navigate('/ai-chair'); setTimerAnchorEl(null); }}>
              AI 主席
            </MenuItem>
            <MenuItem onClick={() => { navigate('/timer-introduction'); setTimerAnchorEl(null); }}>
              计时器介绍
            </MenuItem>
          </Menu>

          {hasAdminAccess() && (
            <Button color="inherit" onClick={() => navigate('/admin')} sx={{ color: 'inherit' }}>
              管理后台
            </Button>
          )}
        
          {/* Login / User */}
          {currentUser ? (
            <Chip
              avatar={<Avatar sx={{ bgcolor: '#07C160', color: '#fff !important' }}>{(currentUser.name || currentUser.username || '管')[0]}</Avatar>}
              label={currentUser.name || currentUser.username || '管理员'}
              onClick={() => {
                pb.authStore.clear();
                setCurrentUser(null);
              }}
              onDelete={() => {
                pb.authStore.clear();
                setCurrentUser(null);
              }}
              deleteIcon={<Typography variant="caption" sx={{ fontSize: '0.7rem', ml: 0.5 }}>退出</Typography>}
              sx={{ ml: 1 }}
            />
          ) : (
            <Button
              variant="outlined"
              size="small"
              onClick={() => navigate('/login')}
              sx={{
                ml: 1,
                borderColor: '#07C160',
                color: '#07C160',
                '&:hover': { bgcolor: '#07C16010', borderColor: '#07C160' },
              }}
            >
              管理员登录
        </Button>
          )}
        </Toolbar>
      </AppBar>

      <Box component="main" sx={{ flex: 1, py: home ? 0 : 4 }}>
        {children}
      </Box>

      {/* Footer always rendered */}
      <Box
        component="footer"
        sx={{
          py: 3,
          px: 2,
          mt: 'auto',
          backgroundColor: (theme) => home ? '#ffffff' : theme.palette.grey[200],
          borderTop: home ? '1px solid #d9dbd1' : undefined,
        }}
      >
        <Box maxWidth="sm">
          <Typography variant="body2" color="text.secondary" align="center">
            © {new Date().getFullYear()} ADA辩论. All rights reserved.
          </Typography>
        </Box>
      </Box>
    </Box>
  );
};

export default Layout;
