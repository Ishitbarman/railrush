import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import Home from './pages/Home';
import Simulate from './pages/Simulate';
import Compare from './pages/Compare';
import Deadlock from './pages/Deadlock';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="simulate" element={<Simulate />} />
        <Route path="compare" element={<Compare />} />
        <Route path="deadlock" element={<Deadlock />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
