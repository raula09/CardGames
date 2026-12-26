import LobbyShell from './features/lobby/LobbyShell.jsx';
import BuraTable from './features/games/bura/BuraTable.jsx';
import { useBuraTableStore } from './features/table/store/useBuraTableStore.js';

/**
 * Root application component. Renders the active Bura table when joined, otherwise the lobby shell.
 *
 * @returns {import('react').JSX.Element} The application root.
 */
export default function App() {
  const tableId = useBuraTableStore((state) => state.tableId);

  return tableId ? <BuraTable /> : <LobbyShell />;
}
