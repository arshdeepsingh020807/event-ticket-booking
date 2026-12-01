import { Moon, Sun } from 'lucide-react';
import { IconButton } from '../ui/primitives';
import { useTheme } from '../../utils/theme';

export function ThemeToggle() {
  const { choice, set } = useTheme();
  const dark =
    choice === 'dark' || (choice === 'system' && document.documentElement.dataset.theme === 'dark');
  return (
    <IconButton
      icon={dark ? Sun : Moon}
      label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={() => set(dark ? 'light' : 'dark')}
    />
  );
}
