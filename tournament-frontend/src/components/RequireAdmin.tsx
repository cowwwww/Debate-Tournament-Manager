import { useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import pb from '../services/pocketbase';
import { hasAdminAccess } from '../services/accessService';

interface RequireAdminProps {
  children: ReactNode;
}

const RequireAdmin = ({ children }: RequireAdminProps) => {
  const [, refresh] = useState(0);

  useEffect(() => pb.authStore.onChange(() => refresh((value) => value + 1)), []);

  return hasAdminAccess() ? children : <Navigate to="/admin" replace />;
};

export default RequireAdmin;
