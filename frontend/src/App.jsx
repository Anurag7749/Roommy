import { Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import Profile from './pages/Profile';
import Preferences from './pages/Preferences';
import Schedule from './pages/Schedule';
import Matches from './pages/Matches';
import MatchDetail from './pages/MatchDetail';
import Connections from './pages/Connections';
import Chat from './pages/Chat';
import Groups from './pages/Groups';
import Safety from './pages/Safety';
import AdminModeration from './pages/AdminModeration';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/matches" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/profile" element={<Profile />} />
      <Route path="/preferences" element={<Preferences />} />
      <Route path="/schedule" element={<Schedule />} />
      <Route path="/matches" element={<Matches />} />
      <Route path="/matches/:id" element={<MatchDetail />} />
      <Route path="/connections" element={<Connections />} />
      <Route path="/chat" element={<Chat />} />
      <Route path="/chat/:conversationId" element={<Chat />} />
      <Route path="/groups" element={<Groups />} />
      <Route path="/safety" element={<Safety />} />
      <Route path="/admin" element={<AdminModeration />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}
