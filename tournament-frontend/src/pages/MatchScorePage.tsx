import { Navigate, useParams } from 'react-router-dom';

export default function MatchScorePage() {
  const { matchId } = useParams();
  return <Navigate to={`/matches/${matchId}/room`} replace />;
}
