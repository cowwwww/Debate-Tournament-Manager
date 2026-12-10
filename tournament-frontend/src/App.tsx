import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider, CssBaseline } from '@mui/material';
import { theme } from './theme';
import Layout from './components/layout/Layout';
import Home from './pages/Home';
import TournamentDetail from './pages/TournamentDetail';
import CreateTournament from './pages/CreateTournament';
import RegisterTournament from './pages/RegisterTournament';
import MatchScorePage from './pages/MatchScorePage';
import ManageMatches from './pages/ManageMatches';
import AdminDashboard from './pages/AdminDashboard';
import AdminLoginPage from './pages/AdminLoginPage';
import RequireAdmin from './components/RequireAdmin';
import TournamentOrganizer from './pages/TournamentOrganizer';
import Resources from './pages/Resources';
import AddResource from './pages/AddResource';
import ProjectList from './pages/ProjectList';
import CreateProject from './pages/CreateProject';
import RunTimer from './pages/RunTimer';
import MatchRoomPage from './pages/MatchRoomPage';
import AIChair from './pages/AIChair';
import JudgeProfile from './pages/JudgeProfile';
import JudgeList from './pages/Judgelist';
import JudgeDetail from './pages/JudgeDetail';
import TopicList from './pages/TopicList';
import AddTopic from './pages/AddTopic';
import TimerIntroduction from './pages/TimerIntroduction';


function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Router>
        <Layout>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<AdminLoginPage />} />
            <Route path="/tournaments/:id" element={<TournamentDetail />} />
            <Route path="/tournaments/:id/register" element={<RegisterTournament />} />
            <Route path="/create-tournament" element={<RequireAdmin><CreateTournament /></RequireAdmin>} />
            <Route path="/matches/:matchId/score" element={<MatchScorePage />} />
            <Route path="/my-matches" element={<Navigate to="/admin" replace />} />
            <Route path="/tournaments/:id/manage-matches" element={<RequireAdmin><ManageMatches createOnly /></RequireAdmin>} />
            <Route path="/organizer/tournaments/:id/registrations" element={<AdminDashboard />} />
            <Route path="/registration-management" element={<AdminDashboard />} />
            <Route path="/laocaodeadmin" element={<AdminDashboard />} />
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/tournament-organizer" element={<RequireAdmin><TournamentOrganizer /></RequireAdmin>} />
            <Route path="/resources" element={<Resources />} />
            <Route path="/addresource" element={<RequireAdmin><AddResource /></RequireAdmin>} />
            <Route path="/projects" element={<ProjectList />} />
            <Route path="/create-project" element={<CreateProject />} />
            <Route path="/matches/:matchId/room" element={<MatchRoomPage />} />
            <Route path="/ai-chair" element={<AIChair />} />
            <Route path="/run-timer/:id" element={<RunTimer />} />
            <Route path="/judge-profile" element={<RequireAdmin><JudgeProfile /></RequireAdmin>} />
            <Route path="/judge" element={<JudgeList />} />
            <Route path="/judge-detail/:id" element={<JudgeDetail />} />
            <Route path="/topics" element={<TopicList />} />
            <Route path="/add-topic" element={<RequireAdmin><AddTopic /></RequireAdmin>} />
            <Route path="/timer-introduction" element={<TimerIntroduction />} />
            <Route path="/profile" element={<Navigate to="/admin" replace />} />
            <Route path="*" element={<Home />} />
          </Routes>
        </Layout>
      </Router>
    </ThemeProvider>
  );
}

export default App;
